const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { nutrients, normalizeFood } = require('../src/food-model');
const { openDatabase, closeDatabase, createFood, listFoods, getFood, updateFood, deleteFood } = require('../src/database');
const sample = () => ({ brand: ' Test brand ', name: ' Test food ', servingSize: 34, servingUnit: 'g',
  nutrients: Object.fromEntries(nutrients.map(({ key }, i) => [key, 34 * (i + 1)])) });

test('normalization scales all 20 nutrients, preserves units and blanks, and is repeatable', () => {
  assert.equal(nutrients.length, 20);
  for (const unit of ['g', 'ml']) {
    const input = { ...sample(), servingUnit: unit };
    input.nutrients.sodium = null;
    input.nutrients.transFat = 0;
    const result = normalizeFood(input);
    assert.equal(result.servingSize, 100);
    assert.equal(result.servingUnit, unit);
    for (const [i, { key }] of nutrients.entries()) {
      assert.equal(result.nutrients[key], key === 'sodium' ? null : key === 'transFat' ? 0 : 100 * (i + 1));
    }
    assert.deepEqual(normalizeFood(result), result);
    assert.equal(input.servingSize, 34);
    assert.equal(input.nutrients.calories, 34);
  }
  assert.equal(normalizeFood({ ...sample(), servingSize: 3 }).nutrients.calories, 1133.33);
  for (const servingSize of [0, -1, NaN, Infinity]) assert.throws(() => normalizeFood({ ...sample(), servingSize }));
});

test('foods persist with all nutrition, and invalid input cannot create rows', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-food-test-'));
  try {
    openDatabase(directory);
    const food = createFood(normalizeFood(sample()));
    assert.equal(listFoods().length, 1);
    assert.equal(food.name, 'Test food');
    assert.equal(food.brand, 'Test brand');
    for (const invalid of [
      { name: '' }, { servingUnit: 'oz' }, { servingSize: 0 },
      { nutrients: { ...sample().nutrients, calories: -1 } },
      { nutrients: { ...sample().nutrients, vitaminA: Infinity } },
    ]) assert.throws(() => createFood({ ...sample(), ...invalid }));
    assert.equal(listFoods().length, 1);
    closeDatabase();
    openDatabase(directory);
    assert.deepEqual(getFood(food.id), food);
    assert.equal(listFoods()[0].id, food.id);
    assert.throws(() => getFood(-1));
    assert.throws(() => getFood(999));
    const other = createFood({ ...sample(), name: 'Other food' });
    const edited = { ...sample(), brand: 'Updated brand', name: 'Updated food', servingSize: 250, servingUnit: 'ml',
      nutrients: Object.fromEntries(nutrients.map(({ key }, i) => [key, i === 0 ? null : i])) };
    const updated = updateFood(food.id, edited);
    assert.equal(updated.id, food.id);
    assert.deepEqual(updated, { ...edited, id: food.id });
    assert.equal(listFoods().length, 2);
    assert.throws(() => updateFood(food.id, { ...edited, servingSize: 0 }));
    assert.deepEqual(getFood(food.id), updated);
    assert.throws(() => updateFood(999, edited));
    assert.throws(() => updateFood('1', edited));
    assert.throws(() => deleteFood('1'));
    assert.throws(() => deleteFood(999));
    closeDatabase();
    openDatabase(directory);
    assert.deepEqual(getFood(food.id), updated);
    deleteFood(food.id);
    closeDatabase();
    openDatabase(directory);
    assert.throws(() => getFood(food.id));
    assert.deepEqual(getFood(other.id), other);
    assert.equal(listFoods().length, 1);
  } finally {
    closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-food-test-'));
    rmSync(directory, { recursive: true, force: true });
  }
});
