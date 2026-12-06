const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { parseCsv, readSubwayFoods } = require('../src/subway-import');
const { openDatabase, closeDatabase, listFoods, getFood, createFood, updateFood, deleteFood, logFood, getLog } = require('../src/database');

test('CSV supports quoted inches, commas, escaped quotes, and line breaks', () => {
  assert.deepEqual(parseCsv('name,note\r\n"6"" Italian","first, second\nthird"\r\n'),
    [{ name: '6" Italian', note: 'first, second\nthird' }]);
  assert.throws(() => parseCsv('a,b\n"unfinished,b'));
  assert.throws(() => parseCsv('a,b\n1,2,3'));
});

test('Subway imports all entries separately, preserves source nutrition, and cannot be edited', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-subway-test-'));
  try {
    openDatabase(directory);
    const imported = listFoods('subway');
    assert.equal(imported.length, 67);
    assert.equal(listFoods().length, 0);
    const bread = getFood(imported.find(food => food.name === '6" Italian').id);
    assert.equal(bread.servingSize, 71);
    assert.equal(bread.nutrients.calories, 210);
    assert.equal(bread.nutrients.protein, 8);
    assert.equal(bread.nutrients.carbohydrates, 39);
    assert.equal(bread.nutrients.sodium, 380);
    assert.equal(bread.nutrients.iron, 15);
    assert.equal(bread.nutrients.calcium, 0);
    assert.equal(bread.nutrients.potassium, null);
    assert.equal(bread.nutrients.vitaminD, null);
    const salt = getFood(imported.find(food => food.name === 'Salt').id);
    assert.equal(salt.servingSize, 0);
    assert.equal(salt.nutrients.sodium, 160);
    assert.throws(() => logFood(salt.id, 1, '2026-12-02'));
    assert.throws(() => updateFood(bread.id, bread));
    assert.throws(() => deleteFood(bread.id));
    const personal = createFood({ ...bread, name: 'Personal sandwich' });
    logFood(bread.id, 35.5, '2026-12-02');
    assert.equal(getLog('2026-12-02').entries[0].nutrients.calories, 105);
    closeDatabase(); openDatabase(directory);
    assert.deepEqual(listFoods('subway'), imported);
    assert.equal(listFoods().length, 1);
    assert.equal(getFood(personal.id).name, 'Personal sandwich');
    assert.equal(getLog('2026-12-02').entries.length, 1);
    assert.equal(readSubwayFoods().length, 67);
  } finally {
    closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-subway-test-'));
    rmSync(directory, { recursive: true, force: true });
  }
});
