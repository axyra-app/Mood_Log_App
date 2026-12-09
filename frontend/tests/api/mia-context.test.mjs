import assert from 'node:assert/strict';
import test from 'node:test';
import { loadMiaProviderContext, parseMiaContextSelection, toMiaMoodBands } from '../../api/_lib/miaContext.ts';
import { MIA_CONTEXT_VERSION, getMiaGreeting, getMiaLocalNameReply } from '../../src/utils/miaContext.ts';

const flags = { version: MIA_CONTEXT_VERSION, useMemory: true, useMood: true };

test('personalization defaults off and cannot accept client data or a legacy permission', () => {
  assert.deepEqual(parseMiaContextSelection('mia', undefined), { useMemory: false, useMood: false });
  assert.deepEqual(parseMiaContextSelection('mia', flags), { useMemory: true, useMood: true });
  for (const value of [true, null, { ...flags, uid: 'other-user' }, { ...flags, scores: [3] },
    { ...flags, version: 'old' }, { ...flags, useMood: 'yes' }, { version: MIA_CONTEXT_VERSION, useMood: true }]) {
    assert.equal(parseMiaContextSelection('mia', value), null);
  }
  assert.equal(parseMiaContextSelection('reflection', flags), null);
});

test('no personalization means no extra reads; each permission only reads its own data', async () => {
  assert.deepEqual(await loadMiaProviderContext({}, 'own-account', { useMemory: false, useMood: false }), {});
  const calls = [];
  const query = {
    where(...args) { calls.push(['where', ...args]); return this; },
    orderBy(...args) { calls.push(['orderBy', ...args]); return this; },
    limit(...args) { calls.push(['limit', ...args]); return this; },
    select(...args) { calls.push(['select', ...args]); return this; },
    get: async () => ({ docs: [9, 4, 6].map((mood) => ({
      data: () => ({ mood, date: 'not shared', notes: 'private content', userId: 'own-account' }),
    })) }),
  };
  const db = { getAll: async (ref, options) => {
    calls.push(['getAll', options]);
    return [await ref.get()];
  }, collection(name) {
    calls.push(['collection', name]);
    if (name === 'moodLogs') return query;
    return { doc(id) {
      calls.push(['doc', id]);
      return { get: async () => ({ data: () => ({ displayName: 'Ficticio', email: 'private@example.test',
        settings: { miaMemory: '  Me sirve salir a caminar.  ', other: 'privado' } }) }) };
    } };
  } };
  assert.deepEqual(await loadMiaProviderContext(db, 'own-account', { useMemory: true, useMood: false }),
    { recuerdoElegido: 'Me sirve salir a caminar.' });
  assert.deepEqual(calls.splice(0), [['collection', 'users'], ['doc', 'own-account'], ['getAll', { fieldMask: ['settings.miaMemory'] }]]);
  assert.deepEqual(await loadMiaProviderContext(db, 'own-account', { useMemory: false, useMood: true }),
    { nivelesRecientes: ['intermedio', 'bajo', 'alto'] });
  assert.deepEqual(calls[0], ['collection', 'moodLogs']);
  assert.deepEqual(calls[1], ['where', 'userId', '==', 'own-account']);
  assert.deepEqual(calls[2].slice(0, 3), ['where', 'createdAt', '>=']);
  assert.ok(Math.abs(calls[2][3].getTime() - (Date.now() - 7 * 86400000)) < 1000);
  assert.deepEqual(calls.slice(3), [['orderBy', 'createdAt', 'desc'], ['limit', 5], ['select', 'mood']]);
});

test('never infers a profile name from an email and caps ranges before forwarding', () => {
  assert.match(getMiaGreeting('Juano Rivera'), /^Hola, Juano\./);
  assert.doesNotMatch(getMiaGreeting('correo@direccion.test'), /correo/);
  assert.deepEqual(toMiaMoodBands([11, null, 10, 3, 7, 5, 8, 2]), ['alto', 'intermedio', 'intermedio', 'bajo', 'alto']);
});

test('answers exact profile-name questions locally without exposing email-derived identities', () => {
  assert.equal(getMiaLocalNameReply('Hola mía, me recuerdas mi nombre?', 'Juano Rivera', 'privado@example.test'), 'En tu perfil apareces como Juano.');
  assert.equal(getMiaLocalNameReply('¡Hola, MIA! ¿Me recuerdas mi nombre?', 'Luz'), 'En tu perfil apareces como Luz.');
  assert.equal(getMiaLocalNameReply('Como me llamo?', 'Juano Rivera', 'privado@example.test'), 'En tu perfil apareces como Juano.');
  assert.equal(getMiaLocalNameReply(' ¿Cuál es mi apodo? ', 'Luz', 'privado@example.test'), 'En tu perfil apareces como Luz.');
  for (const [name, email] of [[null, undefined], ['privado', 'privado@example.test'], ['privado@example.test', 'privado@example.test']]) {
    assert.match(getMiaLocalNameReply('¿Sabes mi nombre?', name, email), /agregar tu apodo/);
    assert.doesNotMatch(getMiaGreeting(name, email), /privado/);
  }
  assert.equal(getMiaLocalNameReply('¿Puedes ver lo que escribí ayer?', 'Juano'), null);
  assert.equal(getMiaLocalNameReply('Me preguntaron cómo me llamo y me dio pena', 'Juano'), null);
});

test('server refuses mood context without current separate sensitive-data consent, including revoked and foreign events', async () => {
  const { recordAiConsentEvent } = await import('../../api/ai.ts');
  const { Timestamp } = await import('firebase-admin/firestore');
  const { AI_CONSENT_VERSION, TERMS_VERSION, PRIVACY_NOTICE_VERSION, ADULT_ELIGIBILITY_VERSION,
    SENSITIVE_SELF_REPORT_CONSENT_VERSION } = await import('../../src/utils/legalVersions.ts');
  const now = Timestamp.now();
  const legal = { userId: 'owner', termsVersion: TERMS_VERSION, privacyNoticeVersion: PRIVACY_NOTICE_VERSION, acceptedAt: now };
  const profile = {
    adultEligibility: { isAdult: true, version: ADULT_ELIGIBILITY_VERSION, attestedAt: now },
    legalAcceptance: legal,
    sensitiveSelfReportConsent: { decision: 'accepted', version: SENSITIVE_SELF_REPORT_CONSENT_VERSION, eventId: 'sensitive-event' },
  };
  const validEvent = { userId: 'owner', decision: 'accepted', version: SENSITIVE_SELF_REPORT_CONSENT_VERSION, recordedAt: now };
  let event;
  const writes = [];
  const db = {
    collection: (name) => ({ doc: () => ({ name, id: 'fake' }) }),
    runTransaction: (callback) => callback({
      get: async ({ name }) => {
        const data = { users: profile, legalAcceptanceEvents: legal, sensitiveDataConsentEvents: event }[name];
        return { exists: !!data, data: () => data };
      },
      create: (ref, payload) => writes.push([ref.name, payload]),
    }),
  };

  for (event of [undefined, { ...validEvent, decision: 'revoked' }, { ...validEvent, userId: 'other' }]) {
    assert.deepEqual(await recordAiConsentEvent('owner', 'chat', db, { useMemory: true, useMood: true }),
      { status: 'consent-unavailable' });
    assert.equal(writes.length, 0);
  }
  event = validEvent;
  assert.equal((await recordAiConsentEvent('owner', 'chat', db, { useMemory: false, useMood: true })).status, 'recorded');
  assert.equal(writes[0][1].consentVersion, AI_CONSENT_VERSION);
  assert.equal(writes[0][1].miaMoodRequested, true);
  assert.equal(writes[0][1].miaMemoryRequested, false);
});
