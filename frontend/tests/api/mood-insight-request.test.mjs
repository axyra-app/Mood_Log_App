import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareMoodInsightRequest } from '../../api/ai.ts';
import { normalizeAiProviderResult } from '../../api/_lib/aiResponse.ts';

const log = (day, hour = '14', mood = 6) => ({
  date: `2026-12-${day}T${hour}:00:00.000Z`,
  mood,
  activities: ['caminar'],
  notes: 'Texto ficticio privado que no debe compartirse.',
});

test('one or two logged days return a local reflection even with duplicate observations', () => {
  for (const moodLogs of [
    [log('01')],
    [log('01'), log('01', '15', 5), log('02')],
    [log('01', '23'), log('02', '01'), log('03', '01')], // Two dates in Bogotá, three in UTC.
  ]) {
    const request = prepareMoodInsightRequest({ moodData: { moodLogs } });
    assert.equal(request.kind, 'local');
    assert.equal('userContent' in request, false);
    const result = normalizeAiProviderResult('mood-analysis', request.result);
    assert.match(result.summary, /no hay registros en suficientes días/);
    assert.deepEqual(result.patterns, []);
    assert.deepEqual(result.keyFactors, []);
    assert.deepEqual(result.recommendations, []);
    assert.equal(result.nextSteps.length, 1);
    assert.match(result.nextSteps[0], /¿.*\?/);
  }
});

test('three distinct days use the anti-recap analysis prompt with unchanged sanitized data', () => {
  const moodLogs = [log('01'), log('02'), log('03')];
  const period = 'semana';
  const request = prepareMoodInsightRequest({ moodData: { moodLogs, period } });
  assert.equal(request.kind, 'provider');
  assert.deepEqual(JSON.parse(request.userContent), {
    period,
    moodLogs: moodLogs.map(({ notes: _notes, ...data }) => data),
  });
  assert.match(request.systemPrompt, /No enumeres días, fechas, puntajes individuales/);
  assert.match(request.systemPrompt, /observaciones comparables de días distintos/);
  assert.match(request.systemPrompt, /si no hay patrón claro, dilo sin inventar uno/);
  assert.match(request.systemPrompt, /recommendations o nextSteps \(solo uno\)/);
  assert.match(request.systemPrompt, /No diagnostiques/);
  assert.equal(prepareMoodInsightRequest({ moodData: { moodLogs: [log('01', '14', 99)] } }), null);
});
