const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildReport, reportHtml } = require('../src/nutrition-report');

const entry = (nutrients = {}, nutrientContext) => ({ name: '<Lunch>', amount: 2, unit: 'serving', nutrients, nutrientContext });
const goals = { calories: 1950, protein: 155, carbs: 200, fat: 60 };
const report = (entries, extra = {}) => buildReport({ entries, goals, now: new Date('2026-12-03T04:59:59Z'), ...extra });
const row = (report, key) => report.rows.find(row => row.key === key);

test('report uses Toronto today and preserves empty days', () => {
  const empty = report([]);
  assert.equal(empty.date, '2026-12-02');
  assert.equal(empty.rows.length, 20);
  assert.match(reportHtml(empty), /No food logged on this date/);
  assert.equal(report([], { now: new Date('2026-12-03T05:00:00Z') }).date, '2026-12-03');
  assert.match(reportHtml(report([entry()])), /&lt;Lunch&gt;: 2\.0 serving/);
});

test('the report heading uses the selected calendar date', () => {
  const historical = report([entry()], { date: '2026-03-08' });
  assert.equal(historical.date, '2026-03-08');
  assert.match(reportHtml(historical), /<p>Sunday, March 8, 2026<\/p>/);
});

test('adult label benchmarks cover both tables independently of profile or saved goals', () => {
  const noGoals = report([], { goals: {} });
  const expected = {
    totalFat: '≤75.0 g', saturatedAndTransFat: '≤20.0 g', fiber: '28.0 g',
    sugars: '≤100.0 g', cholesterol: '≤300.0 mg', sodium: '≤2,300.0 mg',
    potassium: '3,400.0 mg', calcium: '100.0%', iron: '100.0%', vitaminA: '100.0%',
    vitaminC: '100.0%', vitaminD: '100.0%',
  };
  for (const [key, target] of Object.entries(expected)) assert.equal(row(noGoals, key).target, target, key);
  for (const key of ['saturatedFat', 'transFat', 'polyunsaturatedFat', 'monounsaturatedFat', 'sugarAlcohols', 'calories', 'protein', 'carbohydrates']) {
    assert.equal(row(noGoals, key).target, '—', key);
    assert.equal(row(noGoals, key).status, '—', key);
  }
  const withGoals = report([], { profile: { age: 52, sex: 'female' } });
  for (const [key, target] of Object.entries(expected)) {
    if (key !== 'totalFat') assert.equal(row(withGoals, key).target, target, key);
  }
  assert.equal(row(withGoals, 'totalFat').target, '60.0 g');
  assert.equal(row(withGoals, 'sugars').label, 'Total Sugar');
  assert.equal(row(withGoals, 'addedSugars'), undefined);
});

test('saved calorie and macro goals keep their original status and tolerances', () => {
  const withGoals = report([entry({ calories: 1362.7, protein: 102.74, carbohydrates: 213, totalFat: 66 })]);
  assert.deepEqual([row(withGoals, 'calories').target, row(withGoals, 'calories').status, row(withGoals, 'calories').color],
    ['1,950.0 kcal', '587.3 kcal remaining', 'amber']);
  assert.deepEqual([row(withGoals, 'protein').target, row(withGoals, 'protein').logged, row(withGoals, 'protein').status, row(withGoals, 'protein').color],
    ['155.0 g', '102.74 g', '52.26 g remaining', 'red']);
  assert.deepEqual([row(withGoals, 'carbohydrates').target, row(withGoals, 'carbohydrates').status, row(withGoals, 'carbohydrates').color],
    ['200.0 g', '13.0 g above goal', 'green']);
  assert.equal(row(withGoals, 'totalFat').color, 'green');
  const over = report([entry({ totalFat: 66.01, protein: 160 })]);
  assert.equal(row(over, 'totalFat').logged, '66.01 g');
  assert.equal(row(over, 'totalFat').color, 'red');
  assert.equal(row(over, 'protein').status, '5.0 g above goal');
  assert.equal(row(over, 'protein').color, 'green');
});

test('limits compare unrounded totals and leave equality neutral', () => {
  for (const [offset, status, color] of [[-0.001, '<0.01 g remaining', 'green'], [0, 'At limit', ''], [0.001, '<0.01 g over', 'red']]) {
    const combined = report([entry({ saturatedFat: 11 }), entry({ saturatedFat: 1, transFat: 8 + offset })]);
    assert.equal(row(combined, 'saturatedFat').logged, '12.0 g');
    assert.equal(row(combined, 'transFat').logged, '8.0 g');
    assert.equal(row(combined, 'saturatedAndTransFat').logged, '20.0 g');
    assert.equal(row(combined, 'saturatedAndTransFat').status, status);
    assert.equal(row(combined, 'saturatedAndTransFat').color, color);
  }
  const example = report([entry({ sugars: 5.2, addedSugars: 150, transFat: 0.01428, sodium: 2300, cholesterol: 305 })]);
  assert.equal(row(example, 'sugars').status, '94.8 g remaining');
  assert.equal(row(example, 'sugars').color, 'green');
  assert.equal(row(example, 'transFat').logged, '0.01 g');
  assert.equal(row(example, 'sugarAlcohols').logged, '0.0 g');
  assert.equal(row(example, 'sodium').status, 'At limit');
  assert.equal(row(example, 'sodium').color, '');
  assert.equal(row(example, 'cholesterol').status, '5.0 mg over');
  assert.equal(row(example, 'cholesterol').color, 'red');
});

test('intake targets use the portion percentages from the log', () => {
  const intake = report([
    entry({ iron: 20, vitaminA: 110, vitaminD: 99.99, calcium: 100, vitaminC: 100, fiber: 30, potassium: 2500 }, {
      iron: { absolute: 50, unit: 'mg' },
      vitaminA: { preformed: 3100, absolute: 4000, unit: 'µg RAE' },
      vitaminC: { dailyValue: 40, unit: 'mg' },
    }),
    entry({ iron: 17.36 }),
  ]);
  assert.deepEqual([row(intake, 'iron').logged, row(intake, 'iron').status, row(intake, 'iron').color],
    ['37.36%', '62.64 percentage points remaining', 'red']);
  assert.equal(row(intake, 'vitaminA').logged, '110.0%');
  assert.equal(row(intake, 'vitaminC').logged, '100.0%');
  assert.equal(row(intake, 'vitaminD').logged, '99.99%');
  assert.equal(row(intake, 'vitaminD').status, '0.01 percentage points remaining');
  assert.equal(row(intake, 'vitaminD').color, 'red');
  for (const key of ['vitaminA', 'vitaminC', 'calcium', 'fiber']) {
    assert.equal(row(intake, key).status, 'Goal met');
    assert.equal(row(intake, key).color, 'green');
  }
  assert.equal(row(intake, 'potassium').status, '900.0 mg remaining');
  assert.equal(row(intake, 'potassium').color, 'red');
});

test('male profiles aged 19–30 use unrounded recommended intake percentages', () => {
  const targets = {
    vitaminA: [100, '100.0%'],
    vitaminC: [100, '100.0%'],
    calcium: [1000 / 1300 * 100, '76.92%'],
    iron: [8 / 18 * 100, '44.44%'],
    vitaminD: [75, '75.0%'],
  };
  const example = report([entry({ iron: 37.36 })], { profile: { age: 23, sex: 'male' } });
  for (const [key, [threshold, display]] of Object.entries(targets)) {
    assert.equal(row(example, key).target, display);
    for (const age of [19, 30]) {
      const at = amount => row(report([entry({ [key]: amount })], { profile: { age, sex: 'male' } }), key);
      const below = at(threshold - 0.001);
      assert.equal(below.logged, display);
      assert.equal(below.color, 'red');
      assert.equal(below.status, '<0.01 percentage points remaining');
      for (const reached of [at(threshold), at(threshold + 1)]) {
        assert.equal(reached.color, 'green');
        assert.equal(reached.status, 'Goal met');
      }
    }
  }
  assert.deepEqual([row(example, 'iron').logged, row(example, 'iron').status, row(example, 'iron').color],
    ['37.36%', '7.08 percentage points remaining', 'red']);
  for (const profile of [{ age: 18, sex: 'male' }, { age: 31, sex: 'male' }, { age: 23, sex: 'female' }, { sex: 'male' }, { age: 23 }]) {
    const outside = report([], { profile });
    for (const key of Object.keys(targets)) assert.equal(row(outside, key).target, '100.0%');
  }
  assert.deepEqual(example.rows.filter(row => !Object.hasOwn(targets, row.key)),
    report([entry({ iron: 37.36 })]).rows.filter(row => !Object.hasOwn(targets, row.key)));
});

test('maintenance uses the shared sex field and prompts only for missing inputs', () => {
  const profile = { age: '23', sex: 'male', heightFeet: 6, heightInches: 0, latestWeight: { pounds: 180, date: '2026-12-02' } };
  const guidance = profile => reportHtml(report([], { profile })).match(/<strong>Estimated maintenance<\/strong> ([^<]+)<\/p>/)[1];
  assert.equal(guidance(profile), 'To see an adult estimate, add activity level in Settings.');
  assert.equal(guidance({ ...profile, sex: '', activityLevel: 'inactive' }), 'To see an adult estimate, add sex in Settings.');
  assert.equal(guidance({ ...profile, activityLevel: 'inactive', latestWeight: null }), 'To see an adult estimate, record a weight.');
  assert.equal(guidance({ ...profile, age: 18 }), 'Available for adults aged 19 and over.');
  assert.match(guidance({ ...profile, activityLevel: 'inactive' }), /2,843\.92 kcal\/day using inactive activity and 180\.0 lb/);
});
