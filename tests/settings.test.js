const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { openDatabase, closeDatabase, getSettings, saveSettings, saveWeight, getWeight, getDashboard } = require('../src/database');

test('settings persist, validate height, and read the latest dated weight without changing it', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-settings-'));
  try {
    openDatabase(directory);
    assert.deepEqual(getSettings(), { age: null, sex: '', activityLevel: '', heightFeet: null, heightInches: null, latestWeight: null });
    saveWeight('2026-12-02', 179.5);
    saveWeight('2026-11-01', 185);
    const input = { sex: 'male', heightFeet: 5, heightInches: 10.5 };
    const saved = saveSettings({ age: null, activityLevel: '', ...input, latestWeight: { pounds: 99 } });
    assert.deepEqual(saved, { age: null, activityLevel: '', ...input, latestWeight: { date: '2026-12-02', pounds: 179.5 } });
    assert.equal(getWeight('2026-12-02').pounds, 179.5);
    for (const invalid of [null, {}, { ...input, sex: 'invalid' },
      { ...input, heightFeet: 5.5 }, { ...input, heightFeet: -1 }, { ...input, heightFeet: 10 },
      { ...input, heightInches: 12 }, { ...input, heightInches: -1 }, { ...input, heightInches: NaN },
      { ...input, heightFeet: null }, { ...input, heightInches: null },
      { ...input, heightFeet: 0, heightInches: 0 }]) {
      assert.throws(() => saveSettings(invalid));
    }
    assert.deepEqual(getSettings(), saved);
    closeDatabase(); openDatabase(directory);
    assert.deepEqual(getSettings(), saved);
    assert.throws(() => saveSettings({ ...input, age: 51, goals: { calories: 2180, protein: 0 } }));
    assert.deepEqual(getSettings(), saved);
    assert.deepEqual(getDashboard().goals, { calories: 2000, protein: 150, carbs: 250, fat: 65 });
    saveSettings({ ...input, age: 51, sex: 'female', goals: { calories: 2180, protein: 155.5, carbs: 260, fat: 68 } });
    closeDatabase(); openDatabase(directory);
    assert.equal(getSettings().age, 51);
    assert.equal(getSettings().sex, 'female');
    assert.deepEqual(getDashboard().goals, { calories: 2180, protein: 155.5, carbs: 260, fat: 68 });
    assert.throws(() => saveSettings({ ...input, age: -1 }));
    saveWeight('2026-12-03', 178.25);
    assert.deepEqual(getSettings().latestWeight, { date: '2026-12-03', pounds: 178.25 });
    saveSettings({ sex: '', heightFeet: null, heightInches: null });
    assert.equal(getSettings().heightFeet, null);
    assert.equal(getSettings().sex, '');
    assert.equal(getSettings().latestWeight.pounds, 178.25);
  } finally {
    closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-settings-'));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('legacy profiles prefer dietary-reference sex and migrate compatible Gender only once', () => {
  for (const [dietarySex, gender, expected] of [['female', 'male', 'female'], ['', 'male', 'male'], ['', 'nonbinary', '']]) {
    const directory = mkdtempSync(path.join(tmpdir(), 'calo-sex-migration-'));
    try {
      const old = new DatabaseSync(path.join(directory, 'calo.sqlite'));
      try {
        old.exec(`
          CREATE TABLE profile_settings (id INTEGER PRIMARY KEY, gender TEXT NOT NULL DEFAULT '', height_feet INTEGER, height_inches REAL);
          CREATE TABLE report_profile (id INTEGER PRIMARY KEY, age INTEGER, sex TEXT NOT NULL DEFAULT '', activity_level TEXT NOT NULL DEFAULT '', legacy_daily_values TEXT NOT NULL DEFAULT '{}');
        `);
        old.prepare('INSERT INTO profile_settings VALUES (1, ?, 5, 10.5)').run(gender);
        old.prepare('INSERT INTO report_profile VALUES (1, 45, ?, ?, ?)').run(dietarySex, 'active', '{"iron":14}');
      } finally {
        old.close();
      }

      const expectedSettings = { age: 45, sex: expected, activityLevel: 'active', heightFeet: 5, heightInches: 10.5, latestWeight: null };
      const db = openDatabase(directory);
      assert.deepEqual(getSettings(), expectedSettings);
      assert.equal(db.prepare('PRAGMA table_info(profile_settings)').all().some(column => column.name === 'gender'), false);
      assert.equal(db.prepare('PRAGMA table_info(report_profile)').all().some(column => column.name === 'legacy_daily_values'), false);
      closeDatabase();
      openDatabase(directory);
      assert.deepEqual(getSettings(), expectedSettings);
      saveSettings({ ...expectedSettings, sex: '' });
      closeDatabase();
      openDatabase(directory);
      assert.deepEqual(getSettings(), { ...expectedSettings, sex: '' });
    } finally {
      closeDatabase();
      assert.equal(path.dirname(directory), path.resolve(tmpdir()));
      assert.ok(path.basename(directory).startsWith('calo-sex-migration-'));
      rmSync(directory, { recursive: true, force: true });
    }
  }
});
