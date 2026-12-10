const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { nutrients } = require('../src/food-model');
const { shiftDate } = require('../src/date-utils');
const { openDatabase, closeDatabase, createFood, logFood, deleteLogEntry, getWeeklyStatistics, saveGoal } = require('../src/database');

test('weekly statistics use Monday through Sunday, include zeros, and match daily totals', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-statistics-test-'));
  try {
    const db = openDatabase(directory);
    const food = createFood({ name: 'Weekly test', brand: '', servingSize: 100, servingUnit: 'g',
      nutrients: Object.fromEntries(nutrients.map(({ key }) => [key, key === 'calories' ? 100 : null])) });
    const empty = getWeeklyStatistics('2026-12-30');
    assert.equal(empty.startDate, '2026-12-28');
    assert.equal(empty.endDate, '2027-01-03');
    assert.equal(empty.average, 0);
    assert.equal(empty.calorieGoal, 2000);
    assert.equal(empty.days.length, 7);
    assert.ok(empty.days.every(day => day.calories === 0));
    const entries = [];
    for (let i = 0; i < 7; i++) entries.push(logFood(food.id, (i + 1) * 100, shiftDate(empty.startDate, i)));
    logFood(food.id, 10000, '2026-12-27');
    logFood(food.id, 10000, '2027-01-04');
    const week = getWeeklyStatistics('2026-12-30');
    assert.deepEqual(week.days.map(day => day.calories), [100, 200, 300, 400, 500, 600, 700]);
    assert.equal(week.total, 2800);
    assert.equal(week.average, 400);
    assert.deepEqual(getWeeklyStatistics('2026-12-28'), week);
    assert.deepEqual(getWeeklyStatistics('2027-01-03'), week);
    saveGoal('calories', 2300);
    assert.deepEqual(getWeeklyStatistics('2026-12-30'), { ...week, calorieGoal: 2300 });
    deleteLogEntry(entries[6].id);
    assert.equal(getWeeklyStatistics('2026-12-30').average, 300);
    db.prepare('INSERT INTO daily_nutrients (date, calories) VALUES (?, ?)').run('2026-12-28', 70);
    assert.equal(getWeeklyStatistics('2026-12-30').average, 310);
    const dst = getWeeklyStatistics('2026-03-08');
    assert.equal(dst.startDate, '2026-03-02');
    assert.equal(dst.endDate, '2026-03-08');
    assert.throws(() => getWeeklyStatistics('invalid'));
  } finally {
    closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-statistics-test-'));
    rmSync(directory, { recursive: true, force: true });
  }
});
