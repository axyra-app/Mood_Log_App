import assert from 'node:assert/strict';
import test from 'node:test';
import { limitMoodInsightSections, prepareMoodInsightRequest } from '../../api/ai.ts';

const log = (day, hour = '14', mood = 6) => ({
  date: `2026-12-${day}T${hour}:00:00.000Z`,
  mood,
  activities: ['caminar'],
  notes: 'Texto ficticio que no debe compartirse.',
});

test('one or two Bogotá days get a genuine individual prompt with only the latest entry, no date or note', () => {
  for (const moodLogs of [
    [log('01')],
    [log('02'), log('01', '15', 5), log('01')],
    [log('01', '23'), log('02', '01'), log('03', '01')],
  ]) {
    const request = prepareMoodInsightRequest({ moodData: { moodLogs, period: 'month' } });
    assert.equal(request.mode, 'individual');
    assert.match(request.systemPrompt, /No compares con otros días/);
    const latest = [...moodLogs].sort((a, b) => b.date.localeCompare(a.date))[0];
    assert.deepEqual(JSON.parse(request.userContent), { moodLogs: [{ mood: latest.mood, activities: latest.activities }] });
  }
});

test('three and four days get tentative comparisons, five or more can identify evidence-backed recurrence', () => {
  for (const count of [3, 4, 5, 6]) {
    const moodLogs = Array.from({ length: count }, (_, index) => log(`0${index + 1}`));
    moodLogs.push(log('01', '15', 4)); // Multiple records cannot increase the number of days.
    const request = prepareMoodInsightRequest({ moodData: { moodLogs, period: 'semana' } });
    assert.equal(request.mode, count < 5 ? 'preliminary' : 'recurring');
    assert.deepEqual(JSON.parse(request.userContent), {
      period: 'semana',
      moodLogs: moodLogs.map(({ notes: _notes, ...data }) => data),
    });
    assert.match(request.systemPrompt, /No enumeres días, fechas, puntajes individuales/);
    assert.match(request.systemPrompt, /No diagnostiques/);
    assert.match(request.systemPrompt, count < 5 ? /señal inicial, no como tendencia/ : /por sí sola no acredita un patrón/);
  }
});

test('drops generated patterns and factors unless at least five dates are present', () => {
  const result = { summary: 'Una observación', insights: ['Una pregunta'], patterns: ['Un patrón'], keyFactors: ['Un factor'] };
  for (const mode of ['individual', 'preliminary']) {
    assert.deepEqual(limitMoodInsightSections(result, mode), { ...result, patterns: [], keyFactors: [] });
  }
  assert.deepEqual(limitMoodInsightSections(result, 'recurring'), result);
});

test('empty or invalid records never reach the provider', () => {
  assert.equal(prepareMoodInsightRequest({ moodData: { moodLogs: [] } }), null);
  assert.equal(prepareMoodInsightRequest({ moodData: { moodLogs: [log('01', '14', 99)] } }), null);
});
