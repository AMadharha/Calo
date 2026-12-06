const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calendarDate, shiftDate, torontoDate } = require('../src/date-utils');

test('calendar navigation handles month, year, leap-day, and DST boundaries', () => {
  assert.equal(shiftDate('2026-01-01', -1), '2025-12-31');
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDate('2024-03-01', -1), '2024-02-29');
  assert.equal(shiftDate('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftDate('2026-03-08', 1), '2026-03-09');
  assert.equal(shiftDate('2026-11-01', -1), '2026-10-31');
  assert.equal(calendarDate('0001-01-01'), '0001-01-01');
  assert.equal(torontoDate(new Date('2026-12-02T04:59:00Z')), '2026-12-01');
  for (const value of ['2026-02-29', '2026-02-30', '2026-13-01', '2026-1-1', '0000-01-01', '', null, {}, 123]) {
    assert.throws(() => calendarDate(value));
  }
});
