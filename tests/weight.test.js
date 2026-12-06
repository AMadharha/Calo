const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { shiftMonth } = require('../src/date-utils');
const { openDatabase, closeDatabase, getWeight, saveWeight, getMonthlyStatistics, saveGoal } = require('../src/database');

test('daily weight persists, updates in place, and monthly series preserve missing readings', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-weight-test-'));
  try {
    const db = openDatabase(directory);
    assert.equal(getWeight('2024-02-01').pounds, null);
    saveWeight('2024-02-01', 180.5);
    saveWeight('2024-02-01', 179.25);
    saveWeight('2024-02-29', 177);
    saveWeight('2024-03-01', 176);
    for (const value of [0, -1, NaN, Infinity, '', '180', null, 10001]) assert.throws(() => saveWeight('2024-02-01', value));
    assert.throws(() => saveWeight('2024-02-30', 180));
    assert.equal(getWeight('2024-02-01').pounds, 179.25);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM daily_weight').get().count, 3);
    db.prepare('INSERT INTO daily_nutrients (date, calories) VALUES (?, ?)').run('2024-02-01', 1950);
    closeDatabase(); openDatabase(directory);
    const month = getMonthlyStatistics('2024-02-15');
    assert.equal(month.days.length, 29);
    assert.equal(month.startDate, '2024-02-01');
    assert.equal(month.endDate, '2024-02-29');
    assert.deepEqual(month.days[0], { date: '2024-02-01', calories: 1950, weight: 179.25 });
    assert.deepEqual(month.days[1], { date: '2024-02-02', calories: 0, weight: null });
    assert.equal(month.days[28].weight, 177);
    assert.equal(month.calorieGoal, 2000);
    saveGoal('calories', 2300);
    assert.equal(getMonthlyStatistics('2024-02-15').calorieGoal, 2300);
    assert.equal(getMonthlyStatistics('2026-02-01').calorieGoal, 2300);
    assert.equal(getMonthlyStatistics('2026-02-01').days.length, 28);
    assert.equal(getMonthlyStatistics('2026-04-01').days.length, 30);
    assert.equal(getMonthlyStatistics('2026-12-31').days.length, 31);
    assert.equal(shiftMonth('2026-12-31', 1), '2027-01-01');
    assert.equal(shiftMonth('2026-01-31', -1), '2025-12-01');
    assert.equal(shiftMonth('2024-03-31', -1), '2024-02-01');
  } finally {
    closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-weight-test-'));
    rmSync(directory, { recursive: true, force: true });
  }
});
