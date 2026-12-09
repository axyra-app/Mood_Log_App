import assert from 'node:assert/strict';
import test from 'node:test';
import phrases from '../src/content/dailyPhrases.json' with { type: 'json' };
import { phraseForDate } from '../src/utils/dailyPhrase.ts';

const atNoon = (year, month, day) => new Date(Date.UTC(year, month - 1, day, 17));
const days2027 = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const key = (month, day) => [month, day].map(number => String(number).padStart(2, '0')).join('-');

test('every 2027 date has its own non-empty phrase, in calendar order', () => {
  const daily = days2027.flatMap((count, index) =>
    Array.from({ length: count }, (_, day) => phraseForDate(atNoon(2027, index + 1, day + 1))));
  assert.equal(daily.length, 365);
  assert.ok(daily.every(text => text.trim() && text.length <= 110));
  assert.equal(new Set(daily).size, 365);
  assert.deepEqual(daily, Object.values(phrases.calendario2027));
});

test('starts 24 fresh December phrases on December 8 in Colombia; preserves earlier dates', () => {
  assert.equal(Object.keys(phrases.cierre2026).length, 24);
  const daily = Array.from({ length: 24 }, (_, i) => phraseForDate(atNoon(2026, 12, i + 8)));
  assert.equal(new Set(daily).size, 24);
  assert.deepEqual(daily, Object.values(phrases.cierre2026));
  assert.equal(new Set([...daily, ...Object.values(phrases.calendario2027)]).size, 389);
  assert.equal(phraseForDate(new Date('2026-12-08T04:59:59.999Z')), phraseForDate(atNoon(2026, 11, 7)));
  assert.equal(phraseForDate(new Date('2026-12-08T05:00:00Z')), phrases.cierre2026['12-08']);
});

test('advances on the Bogotá day boundary, including New Year and February', () => {
  assert.equal(phraseForDate(new Date('2027-01-01T04:59:59.999Z')), phrases.cierre2026['12-31']);
  assert.equal(phraseForDate(new Date('2027-01-01T05:00:00Z')), phrases.calendario2027['01-01']);
  assert.equal(phraseForDate(new Date('2027-03-01T04:59:59.999Z')), phrases.calendario2027['02-28']);
  assert.equal(phraseForDate(new Date('2027-03-01T05:00:00Z')), phrases.calendario2027['03-01']);
});

test('future dates have a leap-day phrase without shifting the rest of the calendar', () => {
  assert.equal(phraseForDate(atNoon(2028, 2, 29)), phrases.diaBisiesto);
  assert.ok(!Object.values(phrases.calendario2027).includes(phrases.diaBisiesto));
  assert.equal(phraseForDate(atNoon(2028, 3, 1)), phrases.calendario2027[key(3, 1)]);
  assert.equal(phraseForDate(new Date(NaN)), '');
});
