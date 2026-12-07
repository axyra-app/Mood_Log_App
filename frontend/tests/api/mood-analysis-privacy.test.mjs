import assert from 'node:assert/strict';
import test from 'node:test';
import { getMoodData } from '../../api/ai.ts';
import { prepareMoodAnalysis } from '../../src/utils/moodAnalysisPayload.ts';

const date = '2026-12-01T15:00:00.000Z';
const log = { date, mood: 6, energy: 5, stress: 4, sleep: 7, emotions: ['calma'], activities: ['caminar'] };
const note = 'Texto ficticio que no debe salir del diario de ánimo.';

test('current client excludes free-text notes without losing structured fields', () => {
  const prepared = prepareMoodAnalysis([{ ...log, notes: note }], 'semana');
  assert.deepEqual(prepared, {
    moodData: { period: 'semana', moodLogs: [log] },
    totalCount: 1,
    includedCount: 1,
  });
});

test('provider payload discards free-text notes from older clients', () => {
  const moodData = { period: 'semana', moodLogs: [{ ...log, notes: note }] };
  const payload = getMoodData({ moodData });
  assert.deepEqual(JSON.parse(payload), { period: 'semana', moodLogs: [log] });
});

test('provider payload still rejects unknown fields and invalid mood scores', () => {
  assert.equal(getMoodData({ moodData: { moodLogs: [{ ...log, other: note }] } }), null);
  assert.equal(getMoodData({ moodData: { moodLogs: [{ ...log, mood: 20 }] } }), null);
});
