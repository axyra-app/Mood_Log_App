import assert from 'node:assert/strict';
import test from 'node:test';
import { availableJournalTags, filterJournalEntries, journalDayKey } from '../src/utils/journalFilters.ts';

const entries = [
  { title: 'Café con Ana', content: 'Un día tranquilo', tags: ['Trabajo', 'Ánimo'], date: new Date(2026, 11, 6, 23, 58) },
  { title: 'Mañana', content: 'Salir a caminar', tags: ['trabajo', 'Mi rutina'], date: new Date(2026, 11, 7, 0, 1) },
];
const all = { text: '', day: '', tag: '' };

test('journal search finds title, content and tags without requiring accents or case', () => {
  for (const text of ['  CAFE ', 'DIA TRANQUILO', 'animo']) {
    assert.deepEqual(filterJournalEntries(entries, { ...all, text }), [entries[0]]);
  }
  assert.deepEqual(filterJournalEntries(entries, { ...all, text: 'manana' }), []);
  assert.deepEqual(filterJournalEntries(entries, { ...all, text: 'MAÑANA' }), [entries[1]]);
});

test('journal combines exact tags, local calendar date and text', () => {
  assert.equal(journalDayKey(entries[0].date), '2026-12-06');
  assert.deepEqual(filterJournalEntries(entries, { text: 'caminar', day: '2026-12-07', tag: 'TRABAJO' }), [entries[1]]);
  assert.deepEqual(filterJournalEntries(entries, { ...all, tag: 'trab' }), []);
  assert.deepEqual(filterJournalEntries(entries, { ...all, text: '   ' }), entries);
  assert.deepEqual(availableJournalTags(entries), ['Ánimo', 'Mi rutina', 'Trabajo']);
});
