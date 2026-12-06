const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { initialCalculatorState, calculateCalories, heightInputs, weightInput } = require('../src/calorie-calculator');
const db = require('../src/database');

const metric = {
  ...initialCalculatorState({}), units: 'metric', age: '30', sex: 'male', activity: 'moderate',
  height: { units: 'metric', cm: '175' }, weight: { units: 'metric', value: '70' },
};

test('calculator matches the supplied metric and US results with display-only calorie rounding', () => {
  const { result } = calculateCalories(metric);
  assert.equal(result.calories, 1648.75 * 1.465);
  assert.equal(Math.round(result.calories), 2415);
  assert.deepEqual(result.rows.map(row => [row.rate, Math.round(row.loss), Math.round(row.gain)]), [
    ['0.25 kg/week', 2165, 2665], ['0.5 kg/week', 1915, 2915], ['1 kg/week', 1415, 3415],
  ]);
  assert.deepEqual(calculateCalories({ ...metric, activity: 'bmr-only' }).result,
    { calories: 1648.75, bmrOnly: true, rows: [] });
  assert.equal(Math.round(calculateCalories({ ...metric, activity: 'bmr-only' }).result.calories), 1649);

  const us = initialCalculatorState({ age: 30, sex: 'male', heightFeet: 5, heightInches: 10, latestWeight: { pounds: 165 } });
  const estimate = calculateCalories(us).result;
  assert.equal(Math.round(estimate.calories), 2058);
  assert.deepEqual(estimate.rows.map(row => row.rate), ['0.5 lb/week', '1 lb/week', '2 lb/week']);
  assert.equal(Math.round(estimate.rows[1].loss), 1558);
});

test('calculator applies each formula and activity factor and validates just the active input fields', () => {
  const bmr = overrides => calculateCalories({ ...metric, activity: 'bmr-only', ...overrides }).result.calories;
  assert.equal(bmr({ sex: 'female' }), 1482.75);
  assert.ok(Math.abs(bmr({ formula: 'harris-benedict' }) - 1695.667) < 1e-9);
  assert.ok(Math.abs(bmr({ formula: 'harris-benedict', sex: 'female' }) - 1507.133) < 1e-9);
  assert.ok(Math.abs(bmr({ formula: 'katch-mcardle', bodyFatPercent: '20' }) - 1579.6) < 1e-9);
  for (const [activity, factor] of Object.entries({ sedentary: 1.2, light: 1.375, moderate: 1.465, active: 1.55,
    'very-active': 1.725, 'extra-active': 1.9 })) {
    assert.equal(calculateCalories({ ...metric, activity }).result.calories, 1648.75 * factor);
  }
  for (const age of ['15', '80']) assert.ok(calculateCalories({ ...metric, age }).result);
  for (const age of ['', '14.99', '80.01', 'thirty']) {
    const invalid = calculateCalories({ ...metric, age });
    assert.equal(invalid.result, null);
    assert.ok(invalid.errors.age);
  }
  const invalid = calculateCalories({ ...metric, sex: '', weight: { units: 'metric', value: '0' },
    height: { units: 'metric', cm: '1e309' }, formula: 'katch-mcardle', bodyFatPercent: '100' });
  assert.deepEqual(Object.keys(invalid.errors), ['sex', 'cm', 'weight', 'bodyFatPercent']);
  assert.equal(invalid.result, null);
  assert.ok(calculateCalories({ ...metric, bodyFatPercent: '100' }).result);
});

test('unit switches preserve the measured precision and incomplete US height stays incomplete', () => {
  const precise = { ...metric, height: { units: 'metric', cm: '175.123456789' }, weight: { units: 'metric', value: '70.987654321' } };
  const us = { ...precise, units: 'us' };
  const projected = heightInputs(us.height, us.units);
  assert.equal(projected.feet, '5');
  assert.ok(Math.abs(Number(projected.inches) - (175.123456789 / 2.54 - 60)) < 1e-10);
  assert.ok(Math.abs(Number(weightInput(us.weight, us.units)) - 70.987654321 / 0.45359237) < 1e-10);
  assert.equal(calculateCalories(precise).result.calories, calculateCalories(us).result.calories);
  assert.equal(heightInputs(us.height, 'metric').cm, '175.123456789');
  assert.equal(weightInput(us.weight, 'metric'), '70.987654321');

  const height = { units: 'us', feet: '5', inches: '' };
  assert.equal(heightInputs(height, 'metric').cm, '');
  assert.equal(heightInputs(height, 'us').feet, '5');
  assert.ok(calculateCalories({ ...us, height }).errors.inches);
  assert.ok(calculateCalories({ ...precise, height }).errors.cm);
});

test('calculator initializes once from Settings, saves incomplete drafts, and rejects older writes after reopening', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-calculator-test-'));
  try {
    db.openDatabase(directory);
    assert.deepEqual(initialCalculatorState({}), {
      units: 'us', age: '', sex: '', height: { units: 'us', feet: '', inches: '' }, weight: { units: 'us', value: '' },
      activity: 'sedentary', formula: 'mifflin', bodyFatPercent: '',
    });
    db.saveSettings({ age: 30, sex: 'male', heightFeet: 5, heightInches: 10, activityLevel: 'low-active' });
    db.saveWeight('2026-12-05', 165);
    const initial = db.getCalorieCalculator();
    assert.deepEqual(initial, { revision: 0, state: {
      units: 'us', age: '30', sex: 'male', height: { units: 'us', feet: '5', inches: '10' }, weight: { units: 'us', value: '165' },
      activity: 'light', formula: 'mifflin', bodyFatPercent: '',
    } });
    db.saveWeight('2026-12-06', 170);
    assert.deepEqual(db.getCalorieCalculator(), initial);

    const older = { ...initial.state, weight: { units: 'us', value: '160' } };
    const latest = { revision: 2, state: { ...older, age: '', units: 'metric', activity: 'moderate',
      formula: 'katch-mcardle', bodyFatPercent: '20.123', weight: { units: 'us', value: '162.456789' } } };
    assert.equal(db.saveCalorieCalculator(latest), 2);
    assert.equal(db.saveCalorieCalculator({ state: older, revision: 1 }), 2);
    assert.equal(db.getSettings().latestWeight.pounds, 170);
    db.saveSettings({ age: 32, sex: 'female', heightFeet: 6, heightInches: 0, activityLevel: 'active', goals: { calories: 2100 } });
    db.closeDatabase();
    db.openDatabase(directory);
    assert.deepEqual(db.getCalorieCalculator(), latest);
    assert.equal(calculateCalories(latest.state).result, null);
    assert.equal(db.getDashboard().goals.calories, 2100);
    assert.equal(db.getSettings().age, 32);
  } finally {
    db.closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-calculator-test-'));
    rmSync(directory, { recursive: true, force: true });
  }
});
