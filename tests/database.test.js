const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { openDatabase, closeDatabase, getDashboard, saveGoal, torontoDate } = require('../src/database');

test('goals persist, validation protects them, and totals belong to a Toronto day', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-test-'));
  try {
    const db = openDatabase(directory);
    const now = new Date('2026-12-02T04:59:59Z');
    assert.deepEqual(getDashboard(now).totals, { calories: 0, protein: 0, carbs: 0, fat: 0 });
    saveGoal('protein', 123.5);
    saveGoal('calories', 2350);
    for (const invalid of [0, -1, NaN, Infinity, '', '100', null, 100001]) {
      assert.throws(() => saveGoal('protein', invalid));
    }
    assert.throws(() => saveGoal('unknown', 100));
    db.prepare('INSERT INTO daily_nutrients VALUES (?, ?, ?, ?, ?)').run('2026-12-01', 1000, 75, 125, 32);
    assert.equal(getDashboard(now).totals.calories, 1000);
    assert.equal(getDashboard(new Date('2026-12-02T05:00:00Z')).totals.calories, 0);
    closeDatabase();
    openDatabase(directory);
    assert.equal(getDashboard(now).goals.protein, 123.5);
    assert.equal(getDashboard(now).goals.calories, 2350);
    assert.equal(getDashboard(now).totals.calories, 1000);
  } finally {
    closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-test-'));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Toronto calendar day uses EST in winter and EDT in summer', () => {
  assert.equal(torontoDate(new Date('2026-12-02T04:59:59Z')), '2026-12-01');
  assert.equal(torontoDate(new Date('2026-12-02T05:00:00Z')), '2026-12-02');
  assert.equal(torontoDate(new Date('2026-07-02T03:59:59Z')), '2026-07-01');
  assert.equal(torontoDate(new Date('2026-07-02T04:00:00Z')), '2026-07-02');
});
