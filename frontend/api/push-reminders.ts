import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type CollectionReference, type DocumentData, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { PushSubscription, sendNotification } from 'web-push';
import { getFirebaseAdminApp } from './_lib/firebaseAdmin.ts';
import { beginSchedulerRun, classifyDispatch, getSchedulerSource, readSchedulerHealth, readSchedulerStatus, recordIdleMinuteDispatch, type DispatchCounts } from './_lib/pushSchedulerHealth.ts';
import { readRequestBodyWithinLimit } from './_lib/requestUtils.ts';
import { dueDay, localClock, nextReminderCheck, parkedCheckAt } from './_lib/reminderClock.ts';

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const collection = 'dailyPushReminders';
const disabledRetentionMs = 48 * 60 * 60_000;

function secretMatches(token: string, secret: string | undefined) {
  if (!secret) return false;
  const supplied = Buffer.from(token);
  const expected = Buffer.from(secret);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function validSubscription(value: unknown): value is PushSubscription {
  const candidate = value as PushSubscription | null;
  try {
    if (!candidate || typeof candidate.endpoint !== 'string' || candidate.endpoint.length > 2048) return false;
    const url = new URL(candidate.endpoint);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.hash
      && (url.hostname === 'fcm.googleapis.com' || url.hostname === 'updates.push.services.mozilla.com'
        || url.hostname === 'web.push.apple.com' || /^[a-z0-9-]+\.push\.apple\.com$/.test(url.hostname))
      && /^[\w-]{87}$/.test(candidate.keys?.p256dh ?? '')
      && /^[\w-]{22}$/.test(candidate.keys?.auth ?? '');
  } catch {
    return false;
  }
}

const deviceId = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex');
const maxDevices = 8;
type Device = { subscription: PushSubscription; expiresAt: number | null; revision?: string; savedAt?: number };
type Devices = Record<string, Device>;

function readDevices(record: DocumentData | undefined): Devices {
  const devices: Devices = {};
  if (!record) return devices;
  const add = (id: string, value: DocumentData) => {
    if (!validSubscription(value?.subscription) || deviceId(value.subscription.endpoint) !== id) return;
    devices[id] = {
      subscription: value.subscription,
      expiresAt: typeof value.expiresAt === 'number' ? value.expiresAt : null,
      ...(typeof value.revision === 'string' && { revision: value.revision }),
      ...(typeof value.savedAt === 'number' && { savedAt: value.savedAt }),
    };
  };
  if (record.devices && typeof record.devices === 'object') {
    for (const [id, value] of Object.entries(record.devices)) {
      if (/^[a-f0-9]{64}$/.test(id)) add(id, value as DocumentData);
    }
  } else if (validSubscription(record.subscription)) {
    add(deviceId(record.subscription.endpoint), record);
  }
  return devices;
}

const isExpired = (device: Device, now: number) => device.expiresAt !== null && device.expiresAt <= now;

function storeDevices(tx: Transaction, ref: DocumentReference, previous: DocumentData | undefined, devices: Devices, now: number,
  time = previous?.time, timeZone = previous?.timeZone, lastDay = previous?.lastDay ?? null) {
  const deviceIds = Object.keys(devices);
  const nextCheckAt = reminderCheckAt(devices, now, time, timeZone, lastDay);
  if (deviceIds.length === 1) {
    // Preserve compatibility for one-device users across a rollout/rollback.
    tx.set(ref, { time, timeZone, lastDay, nextCheckAt, ...devices[deviceIds[0]] });
  } else if (deviceIds.length > 1) {
    tx.set(ref, { time, timeZone, lastDay, nextCheckAt, devices, deviceIds });
  } else if (lastDay) {
    const disabledAt = previous?.disabledAt ?? now;
    tx.set(ref, { lastDay, disabledAt, nextCheckAt: disabledAt + disabledRetentionMs });
  } else {
    tx.delete(ref);
  }
}

function reminderCheckAt(devices: Devices, now: number, time: string, timeZone: string, lastDay: string | null) {
  if (!Object.keys(devices).length) return parkedCheckAt;
  const expirations = Object.values(devices).map(device => device.expiresAt ?? parkedCheckAt);
  return Math.min(nextReminderCheck(timeZone, time, now, lastDay), ...expirations);
}

async function endpointOwners(tx: Transaction, reminders: CollectionReference, endpoint: string) {
  const [many, legacy] = await Promise.all([
    tx.get(reminders.where('deviceIds', 'array-contains', deviceId(endpoint)).limit(2)),
    tx.get(reminders.where('subscription.endpoint', '==', endpoint).limit(2)),
  ]);
  return new Set([...many.docs, ...legacy.docs].map(record => record.id));
}

function pushPlatform(endpoint: string): 'android' | 'ios' | null {
  try {
    const host = new URL(endpoint).hostname;
    if (host === 'fcm.googleapis.com') return 'android';
    if (host === 'web.push.apple.com' || /^[a-z0-9-]+\.push\.apple\.com$/.test(host)) return 'ios';
  } catch { /* invalid endpoint */ }
  return null;
}

export function isFreshCanarySubscription(endpoint: string, savedAt: unknown, since: number, now: number, platform: 'android' | 'ios') {
  return typeof savedAt === 'number' && Number.isSafeInteger(savedAt) && savedAt >= since && savedAt <= now
    && pushPlatform(endpoint) === platform;
}


export function isFreshAppleCanarySubscription(endpoint: string, savedAt: unknown, since: number, now: number) {
  return isFreshCanarySubscription(endpoint, savedAt, since, now, 'ios');
}

export function createPushReminderHandler(deliver?: typeof sendNotification, clock = () => new Date(), getApp = getFirebaseAdminApp) {
  return async function fetch(request: Request) {
    const publicKey = process.env.PUSH_PUBLIC_KEY;
    const privateKey = process.env.PUSH_PRIVATE_KEY;
    const schedulerSecret = process.env.PUSH_SCHEDULER_SECRET;
    const configured = Boolean(publicKey && privateKey && schedulerSecret);
    const pilotProject = process.env.PUSH_PILOT_PROJECT_ID;
    const pilotUid = process.env.PUSH_PILOT_UID;
    const pilotMode = Boolean(pilotProject || pilotUid);
    const pilotConfirmed = request.headers.get('x-mood-log-pilot') === 'phone-locked';
    const validPilot = Boolean(pilotUid && /^[a-zA-Z0-9_-]{1,128}$/.test(pilotUid)
      && pilotProject && pilotProject !== 'mood-log-app-01'
      && pilotProject === process.env.FIREBASE_PROJECT_ID);
    if (pilotMode && !validPilot) return json({}, 503);
    if (request.method === 'POST' && pilotMode !== pilotConfirmed) return json({}, 403);
    const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return json({}, 401);
    const params = new URL(request.url).searchParams;
    const health = params.get('health') === '1';
    const probe = params.get('probe') === '1';
    const canary = params.get('canary') === '1';
    const dispatchCheck = params.get('dispatchCheck') === '1';
    const minuteDispatch = params.get('minute') === '1';
    const indexCoverage = params.get('indexCoverage') === '1';
    const source = getSchedulerSource(request.headers.get('x-mood-log-scheduler'));
    const migrationSource = process.env.PUSH_MIGRATION_SCHEDULER_SOURCE;
    const migrationSecret = process.env.PUSH_MIGRATION_SCHEDULER_SECRET;
    const healthSecret = process.env.PUSH_HEALTH_SECRET;
    const probeHash = process.env.PUSH_CLOUDFLARE_PROBE_SHA256;
    const dispatchHash = process.env.PUSH_CLOUDFLARE_DISPATCH_SHA256;
    const dedicatedProbeToken = Boolean(probeHash && /^[a-f0-9]{64}$/.test(probeHash)
      && secretMatches(deviceId(token), probeHash));
    const dedicatedDispatchToken = Boolean(dispatchHash && /^[a-f0-9]{64}$/.test(dispatchHash)
      && dispatchHash !== probeHash && secretMatches(deviceId(token), dispatchHash));
    if (dedicatedDispatchToken && (request.method !== 'POST' || probe || health || canary || source !== 'cloudflare' || pilotMode)) {
      return json({}, 401);
    }
    if (dedicatedProbeToken && (request.method !== 'POST' || !probe || health || canary || dispatchCheck || source !== 'cloudflare' || pilotMode)) {
      return json({}, 401);
    }
    if (health && (pilotMode || request.method !== 'GET' || healthSecret === schedulerSecret || healthSecret === migrationSecret
      || !secretMatches(token, healthSecret))) return json({}, 401);
    if (indexCoverage && !health) return json({}, 401);
    if (minuteDispatch && (!dedicatedDispatchToken || health || probe || canary || dispatchCheck)) return json({}, 401);
    if (request.method === 'POST') {
      if (!source || (pilotMode && (probe || source !== 'github-actions'))) return json({}, 400);
      const sourceSecret = source === 'github-actions' ? schedulerSecret
        : source === migrationSource && migrationSecret !== schedulerSecret ? migrationSecret : undefined;
      if (!dedicatedProbeToken && !dedicatedDispatchToken && !secretMatches(token, sourceSecret)) return json({}, 401);
      // The operator can check the new job without reading subscriptions or invoking Web Push.
      if (dispatchCheck) return dedicatedDispatchToken
        ? json({ ok: true, outcome: 'dispatch-check-ok', enabled: process.env.PUSH_CLOUDFLARE_DISPATCH === 'true' })
        : json({}, 401);
      if (source === 'cloudflare' && dispatchHash && !probe && !canary && !dedicatedDispatchToken) return json({}, 401);
      // Keep the existing GitHub job running normally; the new scheduler is
      // explicitly limited to no-send probes or a single selected device per platform.
      if (canary ? (probe || pilotMode || source !== 'cloudflare')
        : (source === 'cloudflare' && !probe && process.env.PUSH_CLOUDFLARE_DISPATCH !== 'true')) return json({}, 403);
    }

    try {
      const app = getApp();
      const db = getFirestore(app);
      const reminders = db.collection(collection);
      if (indexCoverage) {
        const [total, indexed] = await Promise.all([
          reminders.count().get(), reminders.where('nextCheckAt', '>=', 0).count().get(),
        ]);
        return json({ total: total.data().count, indexed: indexed.data().count });
      }
      if (health) return json(await readSchedulerHealth(db, clock().getTime()));
      if (request.method === 'POST' && source) {
        if (probe) {
          const finish = await beginSchedulerRun(db, source, 'probe', clock().getTime());
          await finish(clock().getTime(), 'probe-ok');
          return json({ ok: true, outcome: 'probe-ok' });
        }
        if (!publicKey || !privateKey || (!deliver && process.env.MOOD_LOG_USE_FIREBASE_EMULATORS === 'true')) {
          return json({ error: 'Despacho de recordatorios no disponible.' }, 503);
        }
        const send = deliver ?? (await import('web-push')).sendNotification;
        const now = clock();
        const dispatchOptions = {
          TTL: 900, timeout: 4000,
          vapidDetails: { subject: process.env.PUSH_VAPID_SUBJECT || 'https://mood-log-app-main.vercel.app', publicKey, privateKey },
        };
        if (canary) {
          let uid = process.env.PUSH_CANARY_UID ?? '';
          const device = process.env.PUSH_CANARY_DEVICE ?? '';
          const email = process.env.PUSH_CANARY_VERIFIED_EMAIL?.trim().toLowerCase() ?? '';
          const since = Number(process.env.PUSH_CANARY_SINCE ?? 0);
          const until = Number(process.env.PUSH_CANARY_UNTIL ?? 0);
          const requestedPlatform = params.get('platform') ?? 'ios';
          const allowedPlatforms = (process.env.PUSH_CANARY_PLATFORMS ?? 'ios').split(',').map(item => item.trim());
          if (requestedPlatform !== 'ios' && requestedPlatform !== 'android') return json({}, 400);
          const pairing = Boolean(email && !uid && !device && allowedPlatforms.includes(requestedPlatform) && Number.isSafeInteger(since)
            && since > 0 && since <= now.getTime() && until - since <= 60 * 60_000);
          const pinned = !email && /^[a-zA-Z0-9_-]{1,128}$/.test(uid) && /^[a-f0-9]{64}$/.test(device);
          if ((!pinned && !pairing) || !Number.isSafeInteger(until)
            || until <= now.getTime() || until - now.getTime() > 60 * 60_000) {
            return json({ ok: false, outcome: 'canary-closed' }, 409);
          }
          if (pairing) {
            try {
              const account = await getAuth(app).getUserByEmail(email);
              if (account.disabled || !account.emailVerified || account.email?.toLowerCase() !== email)
                return json({ ok: false, outcome: 'canary-closed' }, 409);
              uid = account.uid;
            } catch { return json({ ok: false, outcome: 'canary-closed' }, 409); }
          }
          const ref = reminders.doc(uid);
          // Keep the already deployed iOS claim key so an in-flight rollout cannot send it twice.
          const claim = db.collection('pushPilotDispatches').doc('canary-' + String(until) + (pairing && requestedPlatform === 'android' ? '-android' : ''));
          const subscription = await db.runTransaction(async tx => {
            if ((await tx.get(claim)).exists || clock().getTime() >= until) return null;
            const value = (await tx.get(ref)).data();
            const entries = Object.entries(readDevices(value)).filter(([id, candidate]) =>
              !isExpired(candidate, clock().getTime()) && (pinned ? id === device :
                isFreshCanarySubscription(candidate.subscription.endpoint, candidate.savedAt, since, clock().getTime(), requestedPlatform)));
            // If two eligible handsets share one provider, do not guess which was selected.
            if (entries.length !== 1) return null;
            const candidate = entries[0][1];
            if (!(await tx.get(db.collection('users').doc(uid))).exists
              || (await tx.get(db.collection('accountDeletionRequests').doc(uid))).exists) return null;
            const matching = await endpointOwners(tx, reminders, candidate.subscription.endpoint);
            if (matching.size !== 1 || !matching.has(uid)) return null;
            tx.create(claim, { attemptedAt: now });
            return candidate.subscription;
          });
          if (!subscription) return json({ ok: false, outcome: 'canary-already-attempted-or-unavailable' }, 409);
          try {
            await send(subscription, null, dispatchOptions);
            return json({ ok: true, outcome: 'canary-accepted' });
          } catch {
            // An uncertain delivery is never retried. Keep daily claims and preferences intact.
            return json({ ok: false, outcome: 'canary-unconfirmed' }, 502);
          }
        }
        if (pilotUid && pilotProject) {
          if (app.options.projectId !== pilotProject) return json({}, 503);
          const ref = reminders.doc(pilotUid);
          // One authorization per isolated pilot project, independent of date,
          // subscription renewal, revocation or a process restart.
          const claim = db.collection('pushPilotDispatches').doc('android-once');
          const due = await db.runTransaction(async (tx) => {
            if ((await tx.get(claim)).exists) return null;
            const value = (await tx.get(ref)).data();
            const profile = await tx.get(db.collection('users').doc(pilotUid));
            const deletion = await tx.get(db.collection('accountDeletionRequests').doc(pilotUid));
            const devices = Object.entries(readDevices(value)).filter(([, candidate]) => candidate.revision
              && !isExpired(candidate, now.getTime()) && pushPlatform(candidate.subscription.endpoint) === 'android');
            if (!profile.exists || deletion.exists || devices.length !== 1) return null;
            const [id, candidate] = devices[0];
            const matching = await endpointOwners(tx, reminders, candidate.subscription.endpoint);
            if (matching.size !== 1 || !matching.has(pilotUid)) return null;
            tx.create(claim, { attemptedAt: now });
            return { ...candidate, id };
          });
          if (!due) return json({ error: 'Piloto ya reclamado o sin suscripción activa.' }, 409);
          try {
            await send(due.subscription, null, dispatchOptions);
            return json({ accepted: 1 });
          } catch (error) {
            const status = (error as { statusCode?: number } | null)?.statusCode;
            if (status === 404 || status === 410) {
              await db.runTransaction(async (tx) => {
                const current = (await tx.get(ref)).data();
                const devices = readDevices(current);
                if (devices[due.id]?.revision !== due.revision) return;
                delete devices[due.id];
                storeDevices(tx, ref, current, devices, clock().getTime());
              });
            }
            return json({ accepted: 0, attemptConsumed: true }, 502);
          }
        }
        const startDispatch = () => beginSchedulerRun(db, source, 'dispatch', minuteDispatch ? clock().getTime() : now.getTime());
        let finish = minuteDispatch ? undefined : await startDispatch();
        const counts: DispatchCounts = { attempted: 0, accepted: 0, rejected: 0, unknown: 0, expired: 0 };
        try {
          const cloudflareMaxRecords = 75;
          const batch = minuteDispatch
            ? await reminders.where('nextCheckAt', '<=', now.getTime()).orderBy('nextCheckAt').limit(40).get()
            : source === 'cloudflare' ? await reminders.limit(cloudflareMaxRecords + 1).get() : await reminders.get();
          if (minuteDispatch && batch.empty) {
            await recordIdleMinuteDispatch(db, source, now.getTime(), clock().getTime(), counts);
            return json({ ok: true, ...counts, failed: 0, outcome: 'no-pending' });
          }
          finish ??= await startDispatch();
          if (!minuteDispatch && source === 'cloudflare' && batch.size > cloudflareMaxRecords) {
            await finish(clock().getTime(), 'error', counts);
            return json({ ok: false, outcome: 'scan-limit' }, 503);
          }
          const candidates = batch.docs.filter(snapshot => {
            const value = snapshot.data();
            if (minuteDispatch || typeof value.nextCheckAt !== 'number') return true;
            if (typeof value.disabledAt === 'number' && value.disabledAt <= now.getTime() - disabledRetentionMs) return true;
            const devices = Object.values(readDevices(value));
            if (devices.some(candidate => isExpired(candidate, now.getTime()))) return true;
            if (!devices.length) return false;
            try {
              const day = dueDay(value.timeZone, value.time, now);
              return Boolean(day && (!value.lastDay || value.lastDay < day));
            } catch { return false; }
          });
          const dispatch = async ({ ref }: (typeof candidates)[number]) => {
            const due = await db.runTransaction(async (tx) => {
              const snapshot = await tx.get(ref);
              const value = snapshot.data();
              if (!value) return null;
              const claimTime = clock();
              if (minuteDispatch && (typeof value.nextCheckAt !== 'number' || value.nextCheckAt > claimTime.getTime())) return null;
              if (typeof value.disabledAt === 'number' && value.disabledAt <= claimTime.getTime() - disabledRetentionMs) {
                tx.delete(ref);
                return null;
              }
              const devices = readDevices(value);
              const expired = Object.keys(devices).filter(id => isExpired(devices[id], claimTime.getTime()));
              for (const id of expired) delete devices[id];

              let day: string | null = null;
              try { day = dueDay(value.timeZone, value.time, claimTime); } catch { /* invalid schedule */ }
              const attempts: Array<Device & { id: string }> = [];
              if (day && (!value.lastDay || value.lastDay < day) && Object.keys(devices).length) {
                const deletion = await tx.get(db.collection('accountDeletionRequests').doc(ref.id));
                const profile = await tx.get(db.collection('users').doc(ref.id));
                if (!deletion.exists && profile.exists) {
                  for (const [id, candidate] of Object.entries(devices)) {
                    const owners = await endpointOwners(tx, reminders, candidate.subscription.endpoint);
                    if (owners.size === 1 && owners.has(ref.id)) attempts.push({ ...candidate, id });
                  }
                }
              }
              if (attempts.length || expired.length) {
                const claimedDay = attempts.length ? day : value.lastDay;
                storeDevices(tx, ref, value, devices, claimTime.getTime(), value.time, value.timeZone, claimedDay);
              } else if (minuteDispatch || typeof value.nextCheckAt !== 'number') {
                const checkAt = typeof value.disabledAt === 'number'
                  ? value.disabledAt + disabledRetentionMs
                  : reminderCheckAt(devices, claimTime.getTime(), value.time, value.timeZone, minuteDispatch && day ? day : value.lastDay);
                tx.update(ref, { nextCheckAt: checkAt });
              }
              return { expired: expired.length, attempts, day };
            });
            if (!due) return;
            counts.expired += due.expired;
            for (const device of due.attempts) {
              counts.attempted++;
              try {
                await send(device.subscription, null, dispatchOptions);
                counts.accepted++;
              } catch (error) {
                const status = (error as { statusCode?: number } | null)?.statusCode;
                if (typeof status === 'number' && status >= 400 && status <= 599) counts.rejected++;
                else counts.unknown++;
                if (status !== 404 && status !== 410) continue;
                counts.expired++;
                await db.runTransaction(async (tx) => {
                  const current = (await tx.get(ref)).data();
                  const devices = readDevices(current);
                  const candidate = devices[device.id];
                  if (!candidate || candidate.revision !== device.revision || current?.lastDay !== due.day) return;
                  delete devices[device.id];
                  storeDevices(tx, ref, current, devices, clock().getTime());
                });
              }
            }
          };
          for (let offset = 0; offset < candidates.length; offset += 10) {
            if (minuteDispatch && clock().getTime() - now.getTime() > 30_000) break;
            const results = await Promise.allSettled(candidates.slice(offset, offset + 10).map(dispatch));
            if (results.some(result => result.status === 'rejected')) throw new Error('Incomplete push batch');
          }
          const outcome = classifyDispatch(counts);
          await finish(clock().getTime(), outcome, counts);
          return json({ ok: true, ...counts, failed: counts.rejected + counts.unknown, outcome });
        } catch (error) {
          try {
            finish ??= await startDispatch();
            await finish(clock().getTime(), 'error', counts);
          } catch { /* preserve the original dispatch error */ }
          throw error;
        }
      }

      let uid: string;
      try { ({ uid } = await getAuth(app).verifyIdToken(token, true)); }
      catch { return json({}, 401); }
      if (pilotMode && uid !== pilotUid) return json({}, 403);
      const reminder = reminders.doc(uid);
      if (request.method === 'GET') {
        const record = (await reminder.get()).data();
        const deviceIds = Object.entries(readDevices(record)).filter(([, device]) => !isExpired(device, clock().getTime())).map(([id]) => id);
        return json({
          publicKey: configured ? publicKey : null,
          time: deviceIds.length ? record?.time ?? null : null,
          timeZone: deviceIds.length ? record?.timeZone ?? null : null,
          deviceIds,
          // Preserve legacy single-device clients, without letting them disable all devices.
          deviceId: deviceIds.length === 1 ? deviceIds[0] : null,
          schedulerStatus: !configured ? 'unconfigured' : pilotMode ? 'manual'
            : await readSchedulerStatus(db, clock().getTime()).catch(() => 'unverified'),
        });
      }
      if (request.method === 'DELETE') {
        const requestedDevice = params.get('deviceId');
        if (requestedDevice !== null && !/^[a-f0-9]{64}$/.test(requestedDevice)) return json({}, 400);
        const status = await db.runTransaction(async (tx) => {
          const record = (await tx.get(reminder)).data();
          if (!record) return 200;
          const devices = readDevices(record);
          const ids = Object.keys(devices).filter(id => !isExpired(devices[id], clock().getTime()));
          if (requestedDevice === null && ids.length > 1) return 409;
          const target = requestedDevice ?? ids[0];
          if (!target || !devices[target]) return 200;
          delete devices[target];
          storeDevices(tx, reminder, record, devices, clock().getTime());
          return 200;
        });
        return json({ ok: status === 200 }, status);
      }
      if (request.method !== 'PUT') return json({}, 405);
      if (!configured) return json({}, 503);
      const raw = await readRequestBodyWithinLimit(request, 4096);
      if (raw === null) return json({}, 413);
      let body;
      try { body = JSON.parse(raw); } catch { return json({}, 400); }
      const { subscription, time, timeZone, consent } = body ?? {};
      if (consent !== true || !validSubscription(subscription) || typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
        || typeof timeZone !== 'string' || timeZone.length > 80) return json({}, 400);
      try { localClock(timeZone); } catch { return json({}, 400); }
      const expiresAt = subscription.expirationTime ?? null;
      if (expiresAt !== null && (!Number.isSafeInteger(expiresAt) || expiresAt <= clock().getTime())) return json({}, 400);
      const revision = randomUUID();
      const saved = await db.runTransaction(async (tx) => {
        const deletion = await tx.get(db.collection('accountDeletionRequests').doc(uid));
        const profile = await tx.get(db.collection('users').doc(uid));
        if (deletion.exists || !profile.exists) return 403;
        const previous = (await tx.get(reminder)).data();
        const matching = await endpointOwners(tx, reminders, subscription.endpoint);
        if ([...matching].some(owner => owner !== uid)) return 409;
        const now = clock().getTime();
        const devices = readDevices(previous);
        for (const id of Object.keys(devices)) {
          if (isExpired(devices[id], now)) delete devices[id];
        }
        const id = deviceId(subscription.endpoint);
        if (!devices[id] && Object.keys(devices).length >= maxDevices) return 409;
        devices[id] = {
          subscription: { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } },
          revision, savedAt: now, expiresAt,
        };
        storeDevices(tx, reminder, previous, devices, now, time, timeZone);
        return 200;
      });
      return json({ ok: saved === 200 }, saved);
    } catch {
      return json({ error: 'No pudimos procesar el recordatorio.' }, 503);
    }
  };
}

export default { fetch: createPushReminderHandler() };
