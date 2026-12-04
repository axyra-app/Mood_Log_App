import assert from 'node:assert/strict';
import test from 'node:test';
import { runPushCycle } from './worker.mjs';

test('scheduled Worker defaults to a non-dispatching probe and rejects stale ticks', async () => {
  const config = { PUSH_ENDPOINT: 'https://staging.example.test/api/push-reminders', PUSH_SCHEDULER_SECRET: 'fixture' };
  const tick = { scheduledTime: 1000 };
  const request = async (url, options) => {
    assert.equal(url.search, '?probe=1');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers['X-Mood-Log-Scheduler'], 'cloudflare');
    return Response.json({ ok: true, outcome: 'probe-ok' });
  };
  await runPushCycle(tick, config, request, () => 1000);
  await assert.rejects(runPushCycle(tick, config, request, () => 301000), /late/);
  await assert.rejects(runPushCycle(tick, { ...config, PUSH_ENDPOINT: config.PUSH_ENDPOINT + '?test=1' }, request, () => 1000), /Invalid push endpoint/);
  await runPushCycle(tick, { ...config, PUSH_MODE: 'dispatch' }, async url => {
    assert.equal(url.search, '');
    return Response.json({ ok: true, outcome: 'no-pending' });
  }, () => 1000);
});
