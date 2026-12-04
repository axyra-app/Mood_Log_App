import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { PushSubscription, sendNotification } from 'web-push';
import { getFirebaseAdminApp } from './_lib/firebaseAdmin.ts';
import { beginSchedulerRun, classifyDispatch, getSchedulerSource, readSchedulerHealth, readSchedulerStatus, type DispatchCounts } from './_lib/pushSchedulerHealth.ts';
import { readRequestBodyWithinLimit } from './_lib/requestUtils.ts';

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

function localClock(timeZone: string, now = new Date()) {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return { day: values.year + '-' + values.month + '-' + values.day, time: values.hour + ':' + values.minute };
}

const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

function dueDay(timeZone: string, scheduledTime: string, now: Date): string | null {
  const current = localClock(timeZone, now);
  const scheduled = minuteOfDay(scheduledTime);
  const elapsed = minuteOfDay(current.time) - scheduled;
  if (elapsed >= 0 && elapsed <= 29) return current.day;
  if (elapsed + 1440 <= 29 && elapsed < 0) {
    const earlier = localClock(timeZone, new Date(now.getTime() - 29 * 60_000));
    if (earlier.day !== current.day && minuteOfDay(earlier.time) <= scheduled) return earlier.day;
  }
  return null;
}

const deviceId = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex');

export function isFreshAppleCanarySubscription(endpoint: string, savedAt: unknown, since: number, now: number) {
  if (typeof savedAt !== 'number' || !Number.isSafeInteger(savedAt) || savedAt < since || savedAt > now) return false;
  try {
    const host = new URL(endpoint).hostname;
    return host === 'web.push.apple.com' || /^[a-z0-9-]+\.push\.apple\.com$/.test(host);
  } catch { return false; }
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
    const source = getSchedulerSource(request.headers.get('x-mood-log-scheduler'));
    const migrationSource = process.env.PUSH_MIGRATION_SCHEDULER_SOURCE;
    const migrationSecret = process.env.PUSH_MIGRATION_SCHEDULER_SECRET;
    const healthSecret = process.env.PUSH_HEALTH_SECRET;
    if (health && (pilotMode || request.method !== 'GET' || healthSecret === schedulerSecret || healthSecret === migrationSecret
      || !secretMatches(token, healthSecret))) return json({}, 401);
    if (request.method === 'POST') {
      if (!source || (pilotMode && (probe || source !== 'github-actions'))) return json({}, 400);
      const sourceSecret = source === 'github-actions' ? schedulerSecret
        : source === migrationSource && migrationSecret !== schedulerSecret ? migrationSecret : undefined;
      if (!secretMatches(token, sourceSecret)) return json({}, 401);
      // Keep the existing GitHub job running normally; the new scheduler is
      // explicitly limited to no-send probes or one pinned device.
      if (canary ? (probe || pilotMode || source !== 'cloudflare')
        : (source === 'cloudflare' && !probe && process.env.PUSH_CLOUDFLARE_DISPATCH !== 'true')) return json({}, 403);
    }

    try {
      const app = getApp();
      const db = getFirestore(app);
      if (health) return json(await readSchedulerHealth(db, clock().getTime()));
      const reminders = db.collection(collection);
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
          const applePairing = Boolean(email && !uid && !device && Number.isSafeInteger(since)
            && since > 0 && since <= now.getTime() && until - since <= 60 * 60_000);
          const pinned = !email && /^[a-zA-Z0-9_-]{1,128}$/.test(uid) && /^[a-f0-9]{64}$/.test(device);
          if ((!pinned && !applePairing) || !Number.isSafeInteger(until)
            || until <= now.getTime() || until - now.getTime() > 60 * 60_000) {
            return json({ ok: false, outcome: 'canary-closed' }, 409);
          }
          if (applePairing) {
            try {
              const account = await getAuth(app).getUserByEmail(email);
              if (account.disabled || !account.emailVerified || account.email?.toLowerCase() !== email)
                return json({ ok: false, outcome: 'canary-closed' }, 409);
              uid = account.uid;
            } catch { return json({ ok: false, outcome: 'canary-closed' }, 409); }
          }
          const ref = reminders.doc(uid);
          const claim = db.collection('pushPilotDispatches').doc('canary-' + String(until));
          const subscription = await db.runTransaction(async tx => {
            const value = (await tx.get(ref)).data();
            if ((await tx.get(claim)).exists || !validSubscription(value?.subscription)
              || (pinned ? deviceId(value.subscription.endpoint) !== device
                : !isFreshAppleCanarySubscription(value.subscription.endpoint, value.savedAt, since, clock().getTime()))
              || (typeof value.expiresAt === 'number' && value.expiresAt <= clock().getTime())
              || clock().getTime() >= until) return null;
            if (!(await tx.get(db.collection('users').doc(uid))).exists
              || (await tx.get(db.collection('accountDeletionRequests').doc(uid))).exists) return null;
            const matching = await tx.get(reminders.where('subscription.endpoint', '==', value.subscription.endpoint).limit(2));
            if (matching.size !== 1) return null;
            tx.create(claim, { attemptedAt: now });
            return value.subscription;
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
            if (!profile.exists || deletion.exists || !value?.revision || !validSubscription(value.subscription)
              || (typeof value.expiresAt === 'number' && value.expiresAt <= now.getTime())) return null;
            const matching = await tx.get(reminders.where('subscription.endpoint', '==', value.subscription.endpoint).limit(2));
            if (matching.size !== 1) return null;
            tx.create(claim, { attemptedAt: now });
            return { subscription: value.subscription, revision: value.revision };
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
                if (current?.revision === due.revision) tx.delete(ref);
              });
            }
            return json({ accepted: 0, attemptConsumed: true }, 502);
          }
        }
        const finish = await beginSchedulerRun(db, source, 'dispatch', now.getTime());
        const counts: DispatchCounts = { attempted: 0, accepted: 0, rejected: 0, unknown: 0, expired: 0 };
        try {
          const batch = await reminders.get();
          const candidates = batch.docs.filter(snapshot => {
            const value = snapshot.data();
            if (typeof value.disabledAt === 'number' && value.disabledAt <= now.getTime() - disabledRetentionMs) return true;
            if (!validSubscription(value.subscription)) return false;
            if (typeof value.expiresAt === 'number' && value.expiresAt <= now.getTime()) return true;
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
              if (typeof value.disabledAt === 'number' && value.disabledAt <= claimTime.getTime() - disabledRetentionMs) {
                tx.delete(ref);
                return null;
              }
              if (!validSubscription(value.subscription)) return null;
              if (typeof value.expiresAt === 'number' && value.expiresAt <= claimTime.getTime()) {
                tx.delete(ref);
                return { expired: true } as const;
              }
              let day: string | null;
              try { day = dueDay(value.timeZone, value.time, claimTime); } catch { return null; }
              if (!day || (value.lastDay && value.lastDay >= day)) return null;
              const deletion = await tx.get(db.collection('accountDeletionRequests').doc(ref.id));
              const profile = await tx.get(db.collection('users').doc(ref.id));
              if (deletion.exists || !profile.exists) return null;
              const matching = await tx.get(reminders.where('subscription.endpoint', '==', value.subscription.endpoint).limit(2));
              if (matching.size !== 1) return null;
              tx.update(ref, { lastDay: day });
              return { expired: false, subscription: value.subscription, revision: value.revision, day } as const;
            });
            if (!due) return;
            if (due.expired) {
              counts.expired++;
              return;
            }
            counts.attempted++;
            try {
              await send(due.subscription, null, dispatchOptions);
              counts.accepted++;
            } catch (error) {
              const status = (error as { statusCode?: number } | null)?.statusCode;
              if (typeof status === 'number' && status >= 400 && status <= 599) counts.rejected++;
              else counts.unknown++;
              if (status !== 404 && status !== 410) return;
              counts.expired++;
              await db.runTransaction(async (tx) => {
                const current = (await tx.get(ref)).data();
                if (current?.subscription?.endpoint === due.subscription.endpoint
                  && current.revision === due.revision && current.lastDay === due.day) tx.delete(ref);
              });
            }
          };
          for (let offset = 0; offset < candidates.length; offset += 10) {
            const results = await Promise.allSettled(candidates.slice(offset, offset + 10).map(dispatch));
            if (results.some(result => result.status === 'rejected')) throw new Error('Incomplete push batch');
          }
          const outcome = classifyDispatch(counts);
          await finish(clock().getTime(), outcome, counts);
          return json({ ok: true, ...counts, failed: counts.rejected + counts.unknown, outcome });
        } catch (error) {
          await finish(clock().getTime(), 'error', counts).catch(() => {});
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
        return json({
          publicKey: configured ? publicKey : null,
          time: record?.time ?? null,
          timeZone: record?.timeZone ?? null,
          deviceId: validSubscription(record?.subscription) ? deviceId(record.subscription.endpoint) : null,
          schedulerStatus: !configured ? 'unconfigured' : pilotMode ? 'manual'
            : await readSchedulerStatus(db, clock().getTime()).catch(() => 'unverified'),
        });
      }
      if (request.method === 'DELETE') {
        await db.runTransaction(async (tx) => {
          const record = (await tx.get(reminder)).data();
          if (!record) return;
          if (record.lastDay) {
            // Keep only the daily claim so disabling and re-enabling cannot resend today.
            tx.set(reminder, { lastDay: record.lastDay, disabledAt: record.disabledAt ?? clock().getTime() });
          } else {
            tx.delete(reminder);
          }
        });
        return json({ ok: true });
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
        const previous = await tx.get(reminder);
        const matching = await tx.get(reminders.where('subscription.endpoint', '==', subscription.endpoint));
        if (matching.docs.some(record => record.id !== uid)) return 409;
        tx.set(reminder, {
          subscription: { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } },
          time, timeZone, expiresAt, revision, savedAt: clock().getTime(), lastDay: previous.data()?.lastDay ?? null,
        });
        return 200;
      });
      return json({ ok: saved === 200 }, saved);
    } catch {
      return json({ error: 'No pudimos procesar el recordatorio.' }, 503);
    }
  };
}

export default { fetch: createPushReminderHandler() };
