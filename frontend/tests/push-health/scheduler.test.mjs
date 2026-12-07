import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createPushReminderHandler, isFreshAppleCanarySubscription, isFreshCanarySubscription } from '../../api/push-reminders.ts';
import { beginSchedulerRun, readSchedulerStatus, recordIdleMinuteDispatch } from '../../api/_lib/pushSchedulerHealth.ts';

test('Apple pairing requires a fresh server-side registration and a supported Apple provider', () => {
  const apple = 'https://web.push.apple.com/test';
  assert.equal(isFreshAppleCanarySubscription(apple, 300, 100, 400), true);
  assert.equal(isFreshAppleCanarySubscription('https://abc.push.apple.com/test', 300, 100, 400), true);
  assert.equal(isFreshAppleCanarySubscription(apple, 99, 100, 400), false);
  assert.equal(isFreshAppleCanarySubscription(apple, undefined, 100, 400), false);
  assert.equal(isFreshAppleCanarySubscription(apple, 401, 100, 400), false);
  assert.equal(isFreshAppleCanarySubscription('https://fcm.googleapis.com/test', 300, 100, 400), false);
  assert.equal(isFreshCanarySubscription('https://fcm.googleapis.com/test', 300, 100, 400, 'android'), true);
  assert.equal(isFreshCanarySubscription(apple, 300, 100, 400, 'android'), false);
  assert.equal(isFreshAppleCanarySubscription('https://web.push.apple.com.example.test/test', 300, 100, 400), false);
});

test('health, Bogotá cutoff, cross-scheduler overlap and expiration on isolated Firestore', async () => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:18080');
  const projectId = 'demo-mood-log-push-health';
  const app = initializeApp({ projectId }, randomUUID());
  const db = getFirestore(app);
  const schedulerSecret = randomUUID();
  const readSecret = randomUUID();
  const cloudflareDispatchToken = randomUUID();
  const migrationSecret = randomUUID();
  const dedicatedProbe = randomUUID();
  Object.assign(process.env, {
    PUSH_PUBLIC_KEY: 'test-public',
    PUSH_PRIVATE_KEY: 'test-private',
    PUSH_SCHEDULER_SECRET: schedulerSecret,
    PUSH_HEALTH_SECRET: readSecret,
    PUSH_MIGRATION_SCHEDULER_SOURCE: 'cloudflare',
    PUSH_MIGRATION_SCHEDULER_SECRET: migrationSecret,
    PUSH_CLOUDFLARE_DISPATCH: '',
    PUSH_CLOUDFLARE_DISPATCH_SHA256: createHash('sha256').update(cloudflareDispatchToken).digest('hex'),
    PUSH_CLOUDFLARE_PROBE_SHA256: createHash('sha256').update(dedicatedProbe).digest('hex'),
    PUSH_PILOT_PROJECT_ID: '',
    PUSH_PILOT_UID: '',
  });
  let now = new Date('2026-12-04T12:09:00Z');
  const deliveries = new Map();
  const send = async (subscription, payload) => {
    assert.equal(payload, null);
    const id = subscription.endpoint.split('/').pop();
    deliveries.set(id, (deliveries.get(id) ?? 0) + 1);
    if (id === 'expired-at-provider') throw Object.assign(Error('test'), { statusCode: 410 });
    if (id === 'rejected') throw Object.assign(Error('test'), { statusCode: 429 });
    if (id === 'unknown') throw Error('local timeout fixture');
  };
  const handler = createPushReminderHandler(send, () => now, () => app);
  const request = (method, query, token, source) => handler(new Request('http://127.0.0.1/api/push-reminders' + query, {
    method, headers: { Authorization: 'Bearer ' + token, ...(source && { 'X-Mood-Log-Scheduler': source }) },
  }));
  const health = () => request('GET', '?health=1', readSecret).then(response => response.json());
  const dispatch = source => request('POST', '', source === 'cloudflare' ? cloudflareDispatchToken : schedulerSecret, source).then(response => response.json());
  const seed = async (id, options = {}) => {
    await db.collection('users').doc(id).set({ displayName: 'Ficticia' });
    await db.collection('dailyPushReminders').doc(id).set({
      subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/' + id, keys: { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) } },
      revision: 'synthetic', time: '07:10', timeZone: 'America/Bogota', ...options,
    });
  };

  try {
    assert.equal((await request('GET', '?health=1', schedulerSecret)).status, 401);
    assert.equal((await request('GET', '?health=1', cloudflareDispatchToken)).status, 401);
    assert.equal((await request('POST', '?probe=1', cloudflareDispatchToken, 'cloudflare')).status, 401);
    assert.equal((await request('POST', '?canary=1', cloudflareDispatchToken, 'cloudflare')).status, 401);
    assert.equal((await request('POST', '?dispatchCheck=1', cloudflareDispatchToken)).status, 401);
    assert.equal((await request('POST', '', cloudflareDispatchToken, 'cloudflare')).status, 403);
    assert.deepEqual(await (await request('POST', '?dispatchCheck=1', cloudflareDispatchToken, 'cloudflare')).json(),
      { ok: true, outcome: 'dispatch-check-ok', enabled: false });
    assert.equal(deliveries.size, 0);
    assert.equal((await request('POST', '?probe=1', readSecret, 'cloudflare')).status, 401);
    assert.equal(await readSchedulerStatus(db, now.getTime()), 'unverified');
    await seed('example');
    assert.equal((await request('POST', '?probe=1', schedulerSecret, 'cloudflare')).status, 401);
    assert.equal((await request('POST', '?probe=1', dedicatedProbe, 'cloudflare')).status, 200);
    assert.equal((await request('GET', '?health=1', dedicatedProbe)).status, 401);
    assert.equal((await request('POST', '?canary=1', dedicatedProbe, 'cloudflare')).status, 401);
    assert.equal((await request('POST', '?probe=1', dedicatedProbe, 'github-actions')).status, 401);
    process.env.PUSH_CLOUDFLARE_DISPATCH = 'true';
    assert.equal((await request('POST', '', dedicatedProbe, 'cloudflare')).status, 401);
    process.env.PUSH_CLOUDFLARE_DISPATCH = '';

    const probe = await request('POST', '?probe=1', migrationSecret, 'cloudflare');
    assert.equal((await probe.json()).outcome, 'probe-ok');
    assert.equal((await health()).probe.cloudflare.outcome, 'probe-ok');
    assert.deepEqual((await health()).dispatch, {});
    assert.equal(deliveries.size, 0);
    assert.equal((await request('POST', '', migrationSecret, 'cloudflare')).status, 401);
    assert.equal((await request('POST', '?canary=1', migrationSecret, 'cloudflare')).status, 409);
    Object.assign(process.env, {
      PUSH_CANARY_UID: 'example',
      PUSH_CANARY_DEVICE: 'a'.repeat(64),
      PUSH_CANARY_UNTIL: String(now.getTime() + 30 * 60_000),
    });
    assert.equal((await request('POST', '?canary=1', schedulerSecret)).status, 403);
    assert.equal((await request('POST', '?canary=1', migrationSecret, 'cloudflare')).status, 409);
    assert.equal(deliveries.size, 0);
    await seed('other');
    process.env.PUSH_CANARY_DEVICE = createHash('sha256').update('https://fcm.googleapis.com/fcm/send/example').digest('hex');
    const canaryRuns = await Promise.all(Array.from({ length: 3 }, () =>
      request('POST', '?canary=1', migrationSecret, 'cloudflare')));
    assert.deepEqual(canaryRuns.map(r => r.status).sort(), [200, 409, 409]);
    assert.deepEqual([...deliveries], [['example', 1]]);
    assert.equal((await db.collection('dailyPushReminders').doc('example').get()).data().lastDay, undefined);
    await db.collection('dailyPushReminders').doc('other').delete();
    deliveries.clear();
    process.env.PUSH_CLOUDFLARE_DISPATCH = 'true';
    assert.equal(await readSchedulerStatus(db, now.getTime()), 'unverified');
    assert.equal((await dispatch()).outcome, 'no-pending');
    assert.equal(await readSchedulerStatus(db, now.getTime()), 'recent');

    now = new Date('2026-12-04T12:39:59Z');
    for (const id of ['expired-at-provider', 'rejected', 'unknown']) await seed(id);
    await seed('expired-locally', { expiresAt: now.getTime() - 1 });
    const runs = await Promise.all([dispatch('github-actions'), dispatch('cloudflare')]);
    assert.equal(runs.reduce((sum, run) => sum + run.attempted, 0), 4);
    assert.equal(runs.reduce((sum, run) => sum + run.accepted, 0), 1);
    assert.equal(runs.reduce((sum, run) => sum + run.rejected, 0), 2);
    assert.equal(runs.reduce((sum, run) => sum + run.unknown, 0), 1);
    assert.equal(runs.reduce((sum, run) => sum + run.expired, 0), 2);
    assert.deepEqual([...deliveries.values()], [1, 1, 1, 1]);
    for (const id of ['expired-at-provider', 'expired-locally']) {
      const record = (await db.collection('dailyPushReminders').doc(id).get()).data();
      assert.equal(record?.subscription, undefined);
      assert.equal(record?.devices, undefined);
    }
    const report = await health();
    assert.deepEqual(Object.keys(report.dispatch).sort(), ['cloudflare', 'github-actions']);
    assert.ok(Object.values(report.dispatch).every(record => record.state === 'completed'));
    const summary = JSON.stringify(report);
    for (const forbidden of ['example', 'fcm.googleapis.com', 'subscription', schedulerSecret, migrationSecret, readSecret]) assert.equal(summary.includes(forbidden), false);

    now = new Date('2026-12-04T12:40:00Z');
    await seed('too-late');
    assert.equal((await dispatch('cloudflare')).outcome, 'no-pending');
    assert.equal(deliveries.has('too-late'), false);
    now = new Date('2026-12-04T13:00:00Z');
    assert.equal(await readSchedulerStatus(db, now.getTime()), 'delayed');
    assert.equal((await health()).dispatch.cloudflare.state, 'stale');
    const older = await beginSchedulerRun(db, 'cloudflare', 'dispatch', now.getTime());
    now = new Date('2026-12-04T13:00:05Z');
    const newer = await beginSchedulerRun(db, 'cloudflare', 'dispatch', now.getTime());
    await older(now.getTime(), 'no-pending');
    assert.equal((await health()).dispatch.cloudflare.state, 'running');
    now = new Date('2026-12-04T13:01:06Z');
    assert.equal((await health()).dispatch.cloudflare.state, 'incomplete');
    assert.equal(await readSchedulerStatus(db, now.getTime()), 'degraded');
    await newer(now.getTime(), 'error');
    assert.equal((await health()).dispatch.cloudflare.outcome, 'error');
    // Isolate a minute-priced schedule using only fake endpoints; verify eligibility at :23, not :25.
    now = new Date('2026-12-04T17:22:00Z');
    const registrations = db.collection('dailyPushReminders');
    const minuteToken = cloudflareDispatchToken;
    const minuteRun = () => request('POST', '?minute=1', minuteToken, 'cloudflare').then(r => r.json());
    const coverage = () => request('GET', '?health=1&indexCoverage=1', readSecret).then(r => r.json());
    const nextTickId = 'minute-android';
    const appleId = 'minute-apple';
    const appleEndpoint = 'https://web.push.apple.com/' + appleId;
    const androidEndpoint = 'https://fcm.googleapis.com/fcm/send/' + nextTickId;
    const hash = endpoint => createHash('sha256').update(endpoint).digest('hex');
    const device = endpoint => ({ revision: 'minute', expiresAt: null, subscription: {
      endpoint, keys: { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) },
    } });
    const androidKey = hash(androidEndpoint);
    const appleKey = hash(appleEndpoint);
    await seed('minute-account', { time: '12:23' });
    await registrations.doc('minute-account').set({ time: '12:23', timeZone: 'America/Bogota',
      deviceIds: [androidKey, appleKey], devices: {
        [androidKey]: device(androidEndpoint), [appleKey]: device(appleEndpoint),
      },
    });
    await seed('minute-future', { time: '12:27' });
    assert.equal((await request('POST', '?minute=1', schedulerSecret)).status, 401);
    assert.equal((await request('GET', '?health=1&indexCoverage=1', minuteToken)).status, 401);
    assert.equal((await coverage()).total - (await coverage()).indexed, 2);
    assert.equal((await dispatch('cloudflare')).outcome, 'no-pending');
    assert.equal((await coverage()).total, (await coverage()).indexed);
    assert.equal((await registrations.doc('minute-account').get()).data().nextCheckAt, Date.parse('2026-12-04T17:23:00Z'));
    const beforeIdle = (await db.collection('pushSchedulerHealth').doc('dispatch').get()).updateTime;
    assert.equal((await minuteRun()).outcome, 'no-pending');
    assert.ok((await db.collection('pushSchedulerHealth').doc('dispatch').get()).updateTime.isEqual(beforeIdle));
    now = new Date('2026-12-04T17:23:00Z');
    const minuteRuns = await Promise.all([minuteRun(), minuteRun(), dispatch('github-actions')]);
    assert.equal(minuteRuns.reduce((sum, result) => sum + result.accepted, 0), 2);
    assert.equal(deliveries.get(nextTickId), 1);
    assert.equal(deliveries.get(appleId), 1);
    assert.equal(deliveries.has('minute-future'), false);
    assert.equal((await registrations.doc('minute-account').get()).data().nextCheckAt, Date.parse('2026-12-05T17:23:00Z'));
    // A missed cycle catches up the overdue reminder without double-delivering the previous one.
    now = new Date('2026-12-04T17:29:00Z');
    assert.equal((await minuteRun()).accepted, 1);
    assert.equal((await minuteRun()).outcome, 'no-pending');
    assert.equal(deliveries.get('minute-future'), 1);
  } finally {
    await deleteApp(app);
  }
});

test('idle minute heartbeats avoid repeated writes and do not erase overlapping or recent unhealthy runs', async () => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:18080');
  const app = initializeApp({ projectId: 'demo-mood-log-push-health' }, randomUUID());
  const db = getFirestore(app);
  const ref = db.collection('pushSchedulerHealth').doc('dispatch');
  const source = 'cloudflare';
  const t = Date.parse('2026-12-05T17:00:00Z');
  const counts = { attempted: 0, accepted: 0, rejected: 0, unknown: 0, expired: 0 };
  const idle = offset => recordIdleMinuteDispatch(db, source, t + offset, t + offset + 10, counts);
  const current = async () => (await ref.get()).data()?.[source];
  try {
    await ref.delete();
    await Promise.all([idle(0), idle(0)]);
    const first = await ref.get();
    assert.equal(first.data()[source].outcome, 'no-pending');
    for (let minute = 1; minute < 5; minute++) await idle(minute * 60_000);
    assert.ok((await ref.get()).updateTime.isEqual(first.updateTime));
    await idle(300_000);
    assert.equal((await current()).startedAt, t + 300_000);

    const finish = await beginSchedulerRun(db, source, 'dispatch', t + 360_000);
    await idle(350_000);
    await idle(720_000);
    assert.equal((await current()).finishedAt, undefined);
    assert.equal(await readSchedulerStatus(db, t + 720_000), 'degraded');
    await finish(t + 361_000, 'error', counts);
    await idle(420_000);
    assert.equal((await current()).outcome, 'error');
    await idle(660_000);
    assert.equal((await current()).outcome, 'no-pending');
    assert.equal(await readSchedulerStatus(db, t + 660_000), 'recent');
  } finally {
    await deleteApp(app);
  }
});
