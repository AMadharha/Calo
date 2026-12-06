const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { nutrients, scaleFood } = require('../src/food-model');
const { openDatabase, closeDatabase, createFood, updateFood, deleteFood, logFood, quickAddFood, listFoods, getLog, getDashboard, deleteLogEntry, getFood } = require('../src/database');

test('quick add stores only a log snapshot, validates inputs, and survives reopening', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-quick-add-'));
  try {
    openDatabase(directory);
    const input = { name: 'Lunch bowl', brand: '', servingSize: 2, servingUnit: 'serving',
      nutrients: Object.fromEntries(nutrients.map(({ key }) => [key, null])) };
    Object.assign(input.nutrients, { calories: 650, protein: 32, carbohydrates: 70, totalFat: 22, transFat: 0 });
    const result = quickAddFood(input, '2026-12-02');
    assert.equal(listFoods().length, 0);
    assert.equal(getLog('2026-12-01').entries.length, 0);
    assert.deepEqual(getDashboard('2026-12-02').totals, { calories: 650, protein: 32, carbs: 70, fat: 22 });
    const entry = getLog('2026-12-02').entries[0];
    assert.equal(entry.amount, 2);
    assert.equal(entry.unit, 'serving');
    assert.equal(entry.nutrients.calories, 650); // Nutrition covers the whole amount, not each serving.
    assert.equal(entry.nutrients.vitaminD, null);
    assert.equal(entry.nutrients.transFat, 0);
    for (const invalid of [{ name: '' }, { servingSize: 0 }, { servingUnit: 'unknown' },
      { nutrients: { ...input.nutrients, calories: -1 } }]) {
      assert.throws(() => quickAddFood({ ...input, ...invalid }, '2026-12-02'));
    }
    assert.throws(() => quickAddFood(input, '2026-02-30'));
    assert.equal(getLog('2026-12-02').entries.length, 1);
    input.nutrients.calories = 900;
    closeDatabase(); openDatabase(directory);
    assert.equal(listFoods().length, 0);
    assert.equal(getLog('2026-12-02').entries[0].nutrients.calories, 650);
    deleteLogEntry(result.id);
    assert.equal(getLog('2026-12-02').entries.length, 0);
  } finally {
    closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-quick-add-'));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('portion previews and logs scale, persist, and use Toronto dates without changing history', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-log-test-'));
  try {
    openDatabase(directory);
    const input = { name: 'Food', brand: 'Brand', servingSize: 34, servingUnit: 'g',
      nutrients: Object.fromEntries(nutrients.map(({ key }) => [key, 34])) };
    input.nutrients.vitaminD = null;
    const food = createFood(input);
    const preview = scaleFood(food, 17);
    assert.equal(preview.nutrients.calories, 17);
    assert.equal(preview.nutrients.vitaminD, null);
    assert.equal(food.servingSize, 34);
    const now = new Date('2026-12-02T04:59:59Z');
    for (const amount of [0, -1, NaN, Infinity, '', 1000001]) assert.throws(() => logFood(food.id, amount, now));
    assert.throws(() => logFood(999, 17, now));
    assert.equal(getLog(now).entries.length, 0);
    logFood(food.id, 17, now);
    logFood(food.id, 68, now);
    assert.equal(getLog(now).date, '2026-12-01');
    assert.deepEqual(getDashboard(now).totals, { calories: 85, protein: 85, carbs: 85, fat: 85 });
    assert.equal(getLog(new Date('2026-12-02T05:00:00Z')).entries.length, 0);
    updateFood(food.id, { ...input, name: 'Changed', servingSize: 100 });
    deleteFood(food.id);
    closeDatabase(); openDatabase(directory);
    assert.equal(getLog(now).entries.length, 2);
    assert.equal(getLog(now).entries[0].name, 'Food');
    assert.equal(getLog(now).entries[0].nutrients.calories, 68);
    assert.deepEqual(getDashboard(now).totals, { calories: 85, protein: 85, carbs: 85, fat: 85 });
    const drink = createFood({ ...input, servingUnit: 'ml' });
    const summer = new Date('2026-07-02T03:59:59Z');
    logFood(drink.id, 51, summer);
    const entry = getLog(summer).entries[0];
    assert.equal(entry.unit, 'ml');
    assert.equal(entry.nutrients.calories, 51);
    assert.equal(entry.date, '2026-07-01');
    assert.throws(() => deleteLogEntry('1'));
    assert.throws(() => deleteLogEntry(-1));
    assert.throws(() => deleteLogEntry(99999));
    const removedId = getLog(now).entries[0].id;
    deleteLogEntry(removedId);
    assert.throws(() => deleteLogEntry(removedId));
    assert.deepEqual(getDashboard(now).totals, { calories: 17, protein: 17, carbs: 17, fat: 17 });
    closeDatabase(); openDatabase(directory);
    assert.equal(getLog(now).entries.length, 1);
    assert.equal(getLog(summer).entries.length, 1);
    assert.equal(getFood(drink.id).id, drink.id);
    deleteLogEntry(getLog(now).entries[0].id);
    assert.equal(getLog(now).entries.length, 0);
    assert.deepEqual(getDashboard(now).totals, { calories: 0, protein: 0, carbs: 0, fat: 0 });
    const past = logFood(drink.id, 10, '2024-02-29');
    const future = logFood(drink.id, 20, '2027-01-01');
    assert.equal(past.date, '2024-02-29');
    assert.equal(future.date, '2027-01-01');
    assert.equal(getLog('2024-02-29').entries.length, 1);
    assert.equal(getDashboard('2024-02-29').totals.calories, 10);
    assert.equal(getDashboard('2027-01-01').totals.calories, 20);
    assert.equal(getDashboard('2026-12-31').totals.calories, 0);
    assert.throws(() => logFood(drink.id, 30, '2026-02-30'));
    assert.throws(() => getLog('invalid'));
    assert.throws(() => getDashboard('2026-13-01'));
    deleteLogEntry(past.id);
    assert.equal(getDashboard('2024-02-29').totals.calories, 0);
    assert.equal(getDashboard('2027-01-01').totals.calories, 20);
  } finally {
    closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-log-test-'));
    rmSync(directory, { recursive: true, force: true });
  }
});
