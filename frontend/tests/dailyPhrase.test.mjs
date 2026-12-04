import assert from 'node:assert/strict';
import test from 'node:test';
import { phraseForDate } from '../src/utils/dailyPhrase.ts';

const atNoon = (month, day, year = 2026) => new Date(Date.UTC(year, month - 1, day, 17));

test('31 unique phrases repeat by Bogotá day number, including in February', () => {
  const january = Array.from({ length: 31 }, (_, index) => phraseForDate(atNoon(1, index + 1)));
  assert.equal(new Set(january).size, 31);
  assert.ok(january.every(Boolean));
  for (const [year, lastDay] of [[2026, 28], [2028, 29]]) {
    for (let day = 1; day <= lastDay; day++)
      assert.equal(phraseForDate(atNoon(2, day, year)), january[day - 1]);
    assert.equal(phraseForDate(atNoon(3, 1, year)), january[0]);
  }
  assert.equal(phraseForDate(new Date('2026-02-01T04:59:59.999Z')), january[30]);
  assert.equal(phraseForDate(new Date('2026-02-01T05:00:00.000Z')), january[0]);
  assert.equal(phraseForDate(new Date('2026-03-01T04:59:59.999Z')), january[27]);
  assert.equal(phraseForDate(new Date('2026-03-01T05:00:00.000Z')), january[0]);
});
