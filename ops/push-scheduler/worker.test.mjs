import assert from 'node:assert/strict';
import test from 'node:test';
import { runPushCycle } from './worker.mjs';

const config = {
  PUSH_ENDPOINT: 'https://example.test/api/push-reminders',
  PUSH_PROBE_TOKEN: 'probe-fixture',
  PUSH_DISPATCH_TOKEN: 'dispatch-fixture',
};
const tick = { cron: '*/5 * * * *', scheduledTime: 1000 };
const minute = { ...tick, cron: '* * * * *' };

test('minute checks can run without touching dispatch; fallback stays unchanged', async () => {
  let calls = 0;
  const request = (expected, secret, payload) => async (url, options) => {
    calls++;
    assert.equal(url.search, expected);
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers.Authorization, 'Bearer ' + secret);
    assert.equal(options.headers['X-Mood-Log-Scheduler'], 'cloudflare');
    return Response.json({ ok: true, ...payload });
  };
  const clock = () => 1000;
  await runPushCycle(minute, config, request('', '', {}), clock);
  assert.equal(calls, 0);
  await runPushCycle(tick, config, request('?probe=1', 'probe-fixture', { outcome: 'probe-ok' }), clock);
  await runPushCycle(tick, { ...config, PUSH_MODE: 'dispatch' }, request('', 'dispatch-fixture', { outcome: 'no-pending' }), clock);
  await runPushCycle(minute, { ...config, PUSH_MINUTE_MODE: 'check' }, request('?dispatchCheck=1', 'dispatch-fixture', { outcome: 'dispatch-check-ok', enabled: true }), clock);
  await runPushCycle(minute, { ...config, PUSH_MINUTE_MODE: 'dispatch' }, request('?minute=1', 'dispatch-fixture', { outcome: 'no-pending' }), clock);
  assert.equal(calls, 4);
});

test('invalid options, stale minute ticks and redirects fail without widening permissions', async () => {
  const options = { ...config, PUSH_MINUTE_MODE: 'dispatch' };
  const request = () => { throw new Error('unexpected outbound request'); };
  await assert.rejects(runPushCycle(minute, options, request, () => 61_000), /late/);
  await assert.rejects(runPushCycle(tick, config, request, () => 301_000), /late/);
  await assert.rejects(runPushCycle(tick, { ...config, PUSH_ENDPOINT: config.PUSH_ENDPOINT + '?test=1' }, request, () => 1000), /Invalid push endpoint/);
  await assert.rejects(runPushCycle(minute, options, async () => new Response('', { status: 302 }), () => 1000), /302/);
});
