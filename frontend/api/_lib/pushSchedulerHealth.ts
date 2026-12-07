import type { Firestore } from 'firebase-admin/firestore';
import { randomUUID } from 'node:crypto';

const sources = ['github-actions', 'cloudflare', 'cloud-scheduler', 'vercel'] as const;
type Source = typeof sources[number];
type Channel = 'dispatch' | 'probe';

export const getSchedulerSource = (header: string | null): Source | null =>
  header === null ? 'github-actions' : sources.find(source => source === header) ?? null;

export type DispatchCounts = {
  attempted: number;
  accepted: number;
  rejected: number;
  unknown: number;
  expired: number;
};

type Outcome = 'no-pending' | 'accepted' | 'rejected' | 'mixed' | 'unknown' | 'error' | 'probe-ok';

interface Run {
  id: string;
  startedAt: number;
  finishedAt?: number;
  outcome?: Outcome;
  counts?: DispatchCounts;
}

const freshnessMs = 12 * 60_000;
const maxRunningMs = 60_000;
const idleHeartbeatMs = 5 * 60_000;
const healthDoc = (db: Firestore, channel: Channel) => db.collection('pushSchedulerHealth').doc(channel);

export function classifyDispatch(counts: DispatchCounts): Outcome {
  if (!counts.attempted) return 'no-pending';
  if (counts.accepted && (counts.rejected || counts.unknown)) return 'mixed';
  if (counts.accepted) return 'accepted';
  return counts.unknown ? 'unknown' : 'rejected';
}

export async function beginSchedulerRun(db: Firestore, source: Source, channel: Channel, startedAt: number) {
  const id = randomUUID();
  const ref = healthDoc(db, channel);
  await ref.set({ [source]: { id, startedAt } }, { mergeFields: [source] });
  return async (finishedAt: number, outcome: Outcome, counts?: DispatchCounts) => {
    await db.runTransaction(async (tx) => {
      const current = (await tx.get(ref)).data()?.[source] as Run | undefined;
      // A late completion from an overlapping invocation must not replace the newer run.
      if (current?.id !== id) return;
      tx.set(ref, { [source]: { id, startedAt, finishedAt, outcome, ...(counts && { counts }) } }, { mergeFields: [source] });
    });
  };
}

// A minute dispatch with an empty due query needs no running marker: it
// performed no delivery work. Keep one periodic completion for liveness.
export async function recordIdleMinuteDispatch(db: Firestore, source: Source, startedAt: number, finishedAt: number, counts: DispatchCounts) {
  const ref = healthDoc(db, 'dispatch');
  await db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data()?.[source] as Run | undefined;
    if (current) {
      const age = startedAt - current.startedAt;
      // Never obscure a recent result, an overlapping run, or a fresh incomplete run.
      if (age < idleHeartbeatMs || (current.finishedAt === undefined && age <= freshnessMs)) return;
    }
    tx.set(ref, { [source]: { id: randomUUID(), startedAt, finishedAt, outcome: 'no-pending', counts } }, { mergeFields: [source] });
  });
}

function summarize(data: Record<string, Run> | undefined, now: number) {
  return Object.fromEntries(sources.flatMap(source => {
    const run = data?.[source];
    if (!run) return [];
    const ageMs = now - run.startedAt;
    const state = ageMs > freshnessMs ? 'stale'
      : run.finishedAt === undefined ? (ageMs > maxRunningMs ? 'incomplete' : 'running') : 'completed';
    return [[source, {
      state, startedAt: run.startedAt, finishedAt: run.finishedAt ?? null,
      outcome: run.outcome ?? null, counts: run.counts ?? null,
    }]];
  }));
}

export async function readSchedulerHealth(db: Firestore, now: number) {
  const [dispatch, probe] = await Promise.all([healthDoc(db, 'dispatch').get(), healthDoc(db, 'probe').get()]);
  return { dispatch: summarize(dispatch.data(), now), probe: summarize(probe.data(), now), freshnessMinutes: freshnessMs / 60_000 };
}

export async function readSchedulerStatus(db: Firestore, now: number) {
  const runs = Object.values(summarize((await healthDoc(db, 'dispatch').get()).data(), now));
  if (!runs.length) return 'unverified';
  if (runs.some(run => run.state === 'incomplete' || (run.state === 'completed'
    && run.outcome !== 'accepted' && run.outcome !== 'no-pending'))) return 'degraded';
  if (runs.some(run => run.state === 'completed')) return 'recent';
  if (runs.some(run => run.state === 'running')) return 'running';
  return runs.every(run => run.state === 'stale') ? 'delayed' : 'degraded';
}
