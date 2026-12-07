import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';

test('a selected calendar day uses a half-open interval, including DST days', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { journalDayBounds } from './src/utils/journalHistoryDays.ts';
    const spring = journalDayBounds('2026-03-08');
    assert.equal(spring.start.getHours(), 0);
    assert.equal(spring.end.getHours(), 0);
    assert.equal((spring.end - spring.start) / 3600000, 23);
    const autumn = journalDayBounds('2026-11-01');
    assert.equal((autumn.end - autumn.start) / 3600000, 25);
    assert.equal(journalDayBounds('2026-02-30'), null);
    assert.equal(journalDayBounds(''), null);
  `], { cwd: new URL('../', import.meta.url), env: { ...process.env, TZ: 'America/New_York' }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});
