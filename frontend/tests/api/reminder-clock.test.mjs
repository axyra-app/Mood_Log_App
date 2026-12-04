import assert from 'node:assert/strict';
import test from 'node:test';
import { dueDay, nextReminderCheck, parkedCheckAt } from '../../api/_lib/reminderClock.ts';

const check = (zone, time, now, day = null) => new Date(nextReminderCheck(zone,time,Date.parse(now),day)).toISOString();
test('uses exact chosen minute, includes the grace window and advances an already claimed day', () => {
  assert.equal(check('America/Bogota','12:23','2026-12-04T17:22:59Z'), '2026-12-04T17:23:00.000Z');
  assert.equal(check('America/Bogota','12:23','2026-12-04T17:26:00Z'), '2026-12-04T17:26:00.000Z');
  assert.equal(check('America/Bogota','12:23','2026-12-04T17:26:00Z','2026-12-04'), '2026-12-05T17:23:00.000Z');
  assert.equal(dueDay('America/Bogota','23:59',new Date('2026-12-05T05:00:00Z')), '2026-12-04');
  assert.equal(check('Asia/Kathmandu','12:23','2026-12-04T06:37:00Z'), '2026-12-04T06:38:00.000Z');
});

test('handles daylight savings gaps, folds and invalid schedules', () => {
  assert.equal(check('America/New_York','02:45','2026-03-08T06:55:00Z'), '2026-03-08T07:00:00.000Z');
  assert.equal(check('America/New_York','02:10','2026-03-08T06:55:00Z'), '2026-03-09T06:10:00.000Z');
  assert.equal(check('America/New_York','01:30','2026-11-01T05:40:00Z','2026-11-01'), '2026-11-02T06:30:00.000Z');
  assert.equal(nextReminderCheck('Invalid/Zone','12:23',0,null), parkedCheckAt);
});
