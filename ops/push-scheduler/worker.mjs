const minuteCron = '* * * * *';
const maxTriggerLagMs = 5 * 60_000;

export async function runPushCycle(controller, env, request = fetch, clock = Date.now) {
  const minute = controller.cron === minuteCron;
  const mode = minute ? (env.PUSH_MINUTE_MODE ?? 'off') : (env.PUSH_MODE ?? 'probe');
  if (mode === 'off' && minute) return;
  if (mode !== 'probe' && mode !== 'check' && mode !== 'dispatch') throw new Error('Invalid scheduler mode');
  const credential = mode === 'probe' ? env.PUSH_PROBE_TOKEN : env.PUSH_DISPATCH_TOKEN;
  if (!credential) throw new Error('Missing scheduler credential');
  const target = new URL(env.PUSH_ENDPOINT ?? 'https://mood-log-app-main.vercel.app/api/push-reminders');
  if (target.protocol !== 'https:' || target.port || target.username || target.password
    || target.pathname !== '/api/push-reminders' || target.search || target.hash) {
    throw new Error('Invalid push endpoint');
  }
  const lag = clock() - controller.scheduledTime;
  // A newer minute tick will catch up: don't fan out several delayed ticks together.
  if (!Number.isFinite(lag) || lag < 0 || lag >= (minute ? 60_000 : maxTriggerLagMs)) {
    throw new Error('Skipped a late or invalid scheduler tick');
  }
  if (mode === 'probe') target.searchParams.set('probe', '1');
  if (mode === 'check') target.searchParams.set('dispatchCheck', '1');
  if (mode === 'dispatch' && minute) target.searchParams.set('minute', '1');
  const response = await request(target, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + credential,
      'X-Mood-Log-Scheduler': 'cloudflare',
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(50_000),
  });
  if (!response.ok) throw new Error('Scheduler API HTTP ' + response.status);
  const result = await response.json();
  if (result.ok !== true || (mode === 'probe' && result.outcome !== 'probe-ok')
    || (mode === 'check' && (result.outcome !== 'dispatch-check-ok' || result.enabled !== true))) {
    throw new Error('Unexpected scheduler response');
  }
  console.info('Mood Log schedule', minute ? 'minute' : 'fallback', result.outcome,
    controller.scheduledTime);
}

export default {
  fetch() { return new Response('Not found', { status: 404 }); },
  scheduled(controller, env, ctx) { ctx.waitUntil(runPushCycle(controller, env)); },
};
