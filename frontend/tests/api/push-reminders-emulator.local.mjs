import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getFirebaseAdminApp } from '../../api/_lib/firebaseAdmin.ts';
import pushReminders, { createPushReminderHandler } from '../../api/push-reminders.ts';

test('push opt-in across Android and iOS, schedule claim, expiry and device revocation', async () => {
  // The Admin helper rejects any project or host other than the loopback demo.
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  Object.assign(process.env, {
    NODE_ENV: 'development', MOOD_LOG_USE_FIREBASE_EMULATORS: 'true',
    FIREBASE_PROJECT_ID: 'demo-mood-log-local',
    FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
    STORAGE_EMULATOR_HOST: 'http://127.0.0.1:9199',
    PUSH_PUBLIC_KEY: 'test-public', PUSH_PRIVATE_KEY: 'test-private',
    PUSH_SCHEDULER_SECRET: randomUUID(),
  });
  const app = getFirebaseAdminApp();
  const auth = getAuth(app);
  const db = getFirestore(app);
  const email = `push-${randomUUID()}@example.test`;
  const password = randomUUID();
  const { uid } = await auth.createUser({ email, password });
  const profile = db.collection('users').doc(uid);
  const reminder = db.collection('dailyPushReminders').doc(uid);
  const pilotClaim = db.collection('pushPilotDispatches').doc('android-once');
  const canaryClaims = [];
  assert.equal((await pilotClaim.get()).exists, false, 'Use a fresh isolated demo pilot project');
  const duplicate = db.collection('dailyPushReminders').doc('duplicate-' + randomUUID());
  const fakeSubscription = () => ({
    endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
    keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) },
  });
  const deliveries = new Map();
  let now = new Date('2040-05-01T23:59:00Z');
  let expiredEndpoint;
  const handle = createPushReminderHandler(async ({ endpoint }, payload) => {
    assert.equal(payload, null);
    deliveries.set(endpoint, (deliveries.get(endpoint) ?? 0) + 1);
    if (endpoint === expiredEndpoint) throw Object.assign(new Error('synthetic expiry'), { statusCode: 410 });
  }, () => now);

  try {
    await profile.set({ displayName: 'Cuenta ficticia para push' });
    const signIn = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    assert.ok(signIn.ok);
    const { idToken } = await signIn.json();
    const request = (method, token, body, phoneLocked = false, query = '') => handle(new Request('http://127.0.0.1/api/push-reminders' + query, {
      method, headers: { Authorization: 'Bearer ' + token, ...(phoneLocked ? { 'x-mood-log-pilot': 'phone-locked' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    const dispatch = () => request('POST', process.env.PUSH_SCHEDULER_SECRET);
    const subscription = fakeSubscription();
    const body = { subscription, time: '19:00', timeZone: 'America/Bogota' };
    assert.equal((await request('PUT', idToken, body)).status, 400);
    assert.equal((await request('PUT', idToken, { ...body, consent: true, timeZone: 'Invalid/Zone' })).status, 400);
    // Start with a pre-upgrade Android subscriber; a new iPhone must not displace it.
    await reminder.set({ subscription, time: body.time, timeZone: body.timeZone });
    const apple = { ...fakeSubscription(), endpoint: 'https://web.push.apple.com/' + randomUUID() };
    const appleId = createHash('sha256').update(apple.endpoint).digest('hex');
    assert.equal((await request('PUT', idToken, { ...body, subscription: apple, consent: true })).status, 200);
    const both = await (await request('GET', idToken)).json();
    assert.equal(both.deviceIds.length, 2);
    assert.equal(both.deviceId, null);
    assert.ok(both.deviceIds.includes(appleId));
    assert.equal(JSON.stringify(both).includes(apple.endpoint), false);
    assert.equal((await request('DELETE', idToken)).status, 409);
    assert.equal((await request('POST', idToken)).status, 401);
    assert.ok((await dispatch()).ok);
    assert.equal(deliveries.has(subscription.endpoint), false);
    now = new Date('2040-05-02T00:05:00Z');
    const externalGuard = await pushReminders.fetch(new Request('http://127.0.0.1/api/push-reminders', {
      method: 'POST', headers: { Authorization: 'Bearer ' + process.env.PUSH_SCHEDULER_SECRET },
    }));
    assert.equal(externalGuard.status, 503);
    await duplicate.set({ subscription, time: body.time, timeZone: body.timeZone });
    assert.equal((await request('PUT', idToken, { ...body, consent: true })).status, 409);
    // Keep the duplicate path isolated, then verify one claim fans out to each phone.
    await duplicate.delete();
    for (const response of await Promise.all([dispatch(), dispatch()])) assert.ok(response.ok);
    assert.equal(deliveries.get(subscription.endpoint), 1);
    assert.equal(deliveries.get(apple.endpoint), 1);
    assert.equal((await request('DELETE', idToken, undefined, false, '?deviceId=' + appleId)).status, 200);
    const onlyAndroid = await (await request('GET', idToken)).json();
    assert.equal(onlyAndroid.deviceIds.length, 1);
    assert.equal(onlyAndroid.deviceIds.includes(appleId), false);
    assert.equal((await request('DELETE', idToken)).status, 200);
    assert.equal((await reminder.get()).data().subscription, undefined);
    assert.equal((await (await request('GET', idToken)).json()).time, null);
    const replacement = fakeSubscription();
    assert.equal((await request('PUT', idToken, { ...body, subscription: replacement, consent: true })).status, 200);
    const metadata = await (await request('GET', idToken)).json();
    assert.equal(metadata.timeZone, 'America/Bogota');
    assert.equal(metadata.time, '19:00');
    assert.match(metadata.deviceId, /^[0-9a-f]{64}$/);
    assert.equal(JSON.stringify(metadata).includes(replacement.endpoint), false);
    await dispatch();
    assert.equal(deliveries.has(replacement.endpoint), false);

    expiredEndpoint = replacement.endpoint;
    now = new Date('2040-05-03T00:05:00Z');
    assert.ok((await dispatch()).ok);
    assert.equal(deliveries.get(replacement.endpoint), 1);
    assert.equal((await reminder.get()).data()?.devices, undefined);
    const finite = { ...fakeSubscription(), expirationTime: now.getTime() + 1000 };
    assert.equal((await request('PUT', idToken, { ...body, subscription: finite, consent: true })).status, 200);
    now = new Date(now.getTime() + 2000);
    await dispatch();
    assert.equal(deliveries.has(finite.endpoint), false);
    assert.equal((await reminder.get()).data()?.devices, undefined);

    assert.equal((await request('PUT', idToken, { ...body, consent: true })).status, 200);
    delete process.env.PUSH_PRIVATE_KEY;
    assert.equal((await request('DELETE', idToken)).status, 200);
    assert.equal((await reminder.get()).data()?.devices, undefined);

    process.env.PUSH_PRIVATE_KEY = 'test-private';
    process.env.PUSH_PILOT_UID = uid;
    process.env.PUSH_PILOT_PROJECT_ID = 'mood-log-app-01';
    assert.equal((await request('PUT', idToken, { ...body, consent: true })).status, 503);
    process.env.PUSH_PILOT_PROJECT_ID = 'demo-mood-log-local';
    const pilotSubscription = fakeSubscription();
    assert.equal((await request('PUT', idToken, { ...body, subscription: pilotSubscription, consent: true })).status, 200);
    assert.equal((await dispatch()).status, 403);
    assert.equal(deliveries.has(pilotSubscription.endpoint), false);
    const pilotDispatch = () => request('POST', process.env.PUSH_SCHEDULER_SECRET, undefined, true);
    const attempts = await Promise.all([pilotDispatch(), pilotDispatch()]);
    assert.deepEqual(attempts.map(response => response.status).sort(), [200, 409]);
    assert.equal(deliveries.get(pilotSubscription.endpoint), 1);
    assert.equal((await request('DELETE', idToken)).status, 200);
    assert.equal((await request('PUT', idToken, { ...body, subscription: replacement, consent: true })).status, 200);
    assert.equal((await pilotDispatch()).status, 409);
    assert.equal(deliveries.get(replacement.endpoint), 1);

    delete process.env.PUSH_PILOT_UID;
    delete process.env.PUSH_PILOT_PROJECT_ID;
    await auth.updateUser(uid, { emailVerified: true });
    const deadline = now.getTime() + 10 * 60_000;
    Object.assign(process.env, {
      PUSH_CANARY_VERIFIED_EMAIL: email, PUSH_CANARY_PLATFORMS: 'ios,android',
      PUSH_CANARY_SINCE: String(now.getTime()), PUSH_CANARY_UNTIL: String(deadline),
      PUSH_MIGRATION_SCHEDULER_SOURCE: 'cloudflare', PUSH_MIGRATION_SCHEDULER_SECRET: randomUUID(),
    });
    canaryClaims.push(db.collection('pushPilotDispatches').doc('canary-' + deadline));
    canaryClaims.push(db.collection('pushPilotDispatches').doc('canary-' + deadline + '-android'));
    const android = fakeSubscription();
    assert.equal((await request('DELETE', idToken)).status, 200);
    for (const sub of [apple, android]) {
      assert.equal((await request('PUT', idToken, { ...body, subscription: sub, consent: true })).status, 200);
    }
    const canary = platform => handle(new Request('http://127.0.0.1/api/push-reminders?canary=1&platform=' + platform, {
      method: 'POST', headers: {
        Authorization: 'Bearer ' + process.env.PUSH_MIGRATION_SCHEDULER_SECRET, 'X-Mood-Log-Scheduler': 'cloudflare',
      },
    }));
    // Require one unambiguous recent subscription before any provider call.
    const ambiguous = fakeSubscription();
    assert.equal((await request('PUT', idToken, { ...body, subscription: ambiguous, consent: true })).status, 200);
    assert.equal((await canary('android')).status, 409);
    assert.equal(deliveries.has(android.endpoint), false);
    const ambiguousId = createHash('sha256').update(ambiguous.endpoint).digest('hex');
    assert.equal((await request('DELETE', idToken, undefined, false, '?deviceId=' + ambiguousId)).status, 200);
    const attemptsPerPhone = await Promise.all([canary('android'), canary('android'), canary('ios'), canary('ios')]);
    assert.deepEqual(attemptsPerPhone.map(response => response.status).sort(), [200, 200, 409, 409]);
    assert.equal(deliveries.get(android.endpoint), 1);
    assert.equal(deliveries.get(apple.endpoint), 2); // one daily, one canary
    assert.deepEqual((await (await request('GET', idToken)).json()).deviceIds.length, 2);
  } finally {
    await Promise.all([...canaryClaims.map(claim => claim.delete()), pilotClaim.delete(), duplicate.delete(), reminder.delete(), profile.delete(), auth.deleteUser(uid)]);
  }
});
