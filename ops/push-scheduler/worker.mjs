const maxTriggerLagMs = 5 * 60_000;

export async function runPushCycle(controller, env, request = fetch, clock = Date.now) {
  const mode = env.PUSH_MODE ?? 'probe';
  if (mode !== 'probe' && mode !== 'canary' && mode !== 'dispatch') throw new Error('Invalid scheduler mode');
  if (!env.PUSH_SCHEDULER_SECRET) throw new Error('Missing scheduler credential');
  const target = new URL(env.PUSH_ENDPOINT);
  if (target.protocol !== 'https:' || target.port || target.username || target.password
    || target.pathname !== '/api/push-reminders' || target.search || target.hash) {
    throw new Error('Invalid push endpoint');
  }

  const lag = clock() - controller.scheduledTime;
  if (!Number.isFinite(lag) || lag < 0 || lag >= maxTriggerLagMs) {
    throw new Error('Skipped a late or invalid scheduler tick');
  }

  if (mode === 'probe' || mode === 'canary') target.searchParams.set(mode, '1');
  const response = await request(target, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.PUSH_SCHEDULER_SECRET}`,
      'X-Mood-Log-Scheduler': 'cloudflare',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(50_000),
  });
  if (!response.ok) throw new Error(`Scheduler API HTTP ${response.status}`);
  const result = await response.json();
  if (result.ok !== true || (mode === 'probe' && result.outcome !== 'probe-ok')
    || (mode === 'canary' && result.outcome !== 'canary-accepted')) {
    throw new Error('Unexpected scheduler response');
  }
}

export default { scheduled: (controller, env) => runPushCycle(controller, env) };
