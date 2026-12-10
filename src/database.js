const { DatabaseSync } = require('node:sqlite');
const { mkdirSync } = require('node:fs');
const path = require('node:path');
const { validateFood, scaleFood } = require('./food-model');
const { torontoDate, calendarDate, shiftDate } = require('./date-utils');
const { importSubway } = require('./subway-import');
const { importRestaurant } = require('./restaurant-import');
const { normalizeAge } = require('./report-profile');
const { activityLabels } = require('./nutrition-reference');
const { migrateServingUnits } = require('./serving-migration');
const { initialCalculatorState, validateCalculatorState } = require('./calorie-calculator');

const restaurantFiles = {
  wendys: 'wendys.csv',
  mcdonalds: 'mcdonalds.csv',
  tacobell: 'tacobell.csv',
  'pizza-pizza': 'pizza_pizza.csv',
  popeyes: 'popeyes.csv',
  kfc: 'kfc.csv',
  'dairy-queen': 'dairy_queen.csv',
  'little-caesars': 'little_caesars.csv',
  dominos: 'dominos.csv',
};
const restaurantSources = new Set(['subway', ...Object.keys(restaurantFiles)]);
const portionUnits = {
  'pizza-pizza': ['slice', 'order', 'container', 'piece', 'pieces'],
  popeyes: ['piece'],
  kfc: ['piece', 'slice'],
  'dairy-queen': ['piece', 'cake', 'slice', 'pizza'],
  'little-caesars': ['slice', 'piece', 'pack'],
  dominos: ['slice', 'pizza', 'piece', 'order'],
};

let database;

function openDatabase(userDataPath) {
  if (!database) {
    mkdirSync(userDataPath, { recursive: true });
    database = new DatabaseSync(path.join(userDataPath, 'calo.sqlite'));
    database.exec(`
      CREATE TABLE IF NOT EXISTS report_profile (id INTEGER PRIMARY KEY CHECK (id = 1), age INTEGER, sex TEXT NOT NULL DEFAULT '');
      INSERT OR IGNORE INTO report_profile (id) VALUES (1);
      CREATE TABLE IF NOT EXISTS profile_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        height_feet INTEGER,
        height_inches REAL
      );
      INSERT OR IGNORE INTO profile_settings (id) VALUES (1);
      CREATE TABLE IF NOT EXISTS calorie_calculator (
        profile_id INTEGER PRIMARY KEY CHECK (profile_id = 1),
        revision INTEGER NOT NULL CHECK (revision >= 0),
        state_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS daily_weight (
        date TEXT PRIMARY KEY,
        pounds REAL NOT NULL CHECK (pounds > 0 AND pounds <= 10000)
      );
      CREATE TABLE IF NOT EXISTS restaurant_foods (
        id INTEGER PRIMARY KEY,
        source TEXT NOT NULL,
        external_key TEXT NOT NULL,
        brand TEXT NOT NULL,
        name TEXT NOT NULL,
        serving_size REAL NOT NULL CHECK (serving_size >= 0),
        serving_unit TEXT NOT NULL CHECK (serving_unit IN ('g', 'ml', 'serving')),
        nutrients_json TEXT NOT NULL,
        metadata_json TEXT NOT NULL,
        UNIQUE(source, external_key)
      );
      CREATE TABLE IF NOT EXISTS food_log (
        id INTEGER PRIMARY KEY,
        date TEXT NOT NULL,
        logged_at TEXT NOT NULL,
        brand TEXT NOT NULL,
        name TEXT NOT NULL,
        amount REAL NOT NULL CHECK (amount > 0),
        unit TEXT NOT NULL CHECK (unit IN ('g', 'ml', 'serving')),
        nutrients_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS food_log_date ON food_log(date);
      CREATE TABLE IF NOT EXISTS foods (
        id INTEGER PRIMARY KEY,
        brand TEXT NOT NULL,
        name TEXT NOT NULL,
        serving_size REAL NOT NULL CHECK (serving_size > 0),
        serving_unit TEXT NOT NULL CHECK (serving_unit IN ('g', 'ml', 'serving')),
        nutrients_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS nutrient_goals (
        metric TEXT PRIMARY KEY CHECK (metric IN ('calories', 'protein', 'carbs', 'fat')),
        goal REAL NOT NULL CHECK (goal > 0 AND goal <= 100000)
      );
      CREATE TABLE IF NOT EXISTS daily_nutrients (
        date TEXT PRIMARY KEY,
        calories REAL NOT NULL DEFAULT 0 CHECK (calories >= 0),
        protein REAL NOT NULL DEFAULT 0 CHECK (protein >= 0),
        carbs REAL NOT NULL DEFAULT 0 CHECK (carbs >= 0),
        fat REAL NOT NULL DEFAULT 0 CHECK (fat >= 0)
      );
      INSERT OR IGNORE INTO nutrient_goals (metric, goal) VALUES
        ('calories', 2000), ('protein', 150), ('carbs', 250), ('fat', 65);
    `);
    try {
      migrateProfileSettings();
      migrateServingUnits(database);
      for (const table of ['foods', 'restaurant_foods', 'food_log']) {
        if (!database.prepare('PRAGMA table_info(' + table + ')').all().some(c => c.name === 'nutrient_context_json')) database.exec('ALTER TABLE ' + table + " ADD COLUMN nutrient_context_json TEXT NOT NULL DEFAULT '{}'");
      }
      importSubway(database);
      for (const [source, filename] of Object.entries(restaurantFiles)) {
        importRestaurant(database, path.join(__dirname, '..', 'fast_food_data', filename), {
          source,
          adaptRow: row => {
            if (source === 'tacobell' && ['fl oz', 'packet'].includes(row.serving_unit)) {
              return { ...row, serving_size: '1', serving_unit: 'serving',
                serving_notes: `One serving = ${row.serving_size} ${row.serving_unit}. ${row.serving_notes || ''}` };
            }
            if (portionUnits[source]?.includes(row.serving_unit)) {
              // One Calo serving is the published portion, which may be half an order or several pieces.
              return { ...row, serving_size: '1', serving_unit: 'serving' };
            }
            return row;
          },
        });
      }
    }
    catch (error) { closeDatabase(); throw error; }
    require('./nutrient-recovery').recoverStoredContexts(database);
  }
  return database;
}

function migrateProfileSettings() {
  database.exec('BEGIN IMMEDIATE');
  try {
    const profileColumns = database.prepare('PRAGMA table_info(report_profile)').all().map(column => column.name);
    if (!profileColumns.includes('activity_level')) database.exec("ALTER TABLE report_profile ADD COLUMN activity_level TEXT NOT NULL DEFAULT ''");
    if (profileColumns.includes('legacy_daily_values')) database.exec('ALTER TABLE report_profile DROP COLUMN legacy_daily_values');
    const hasGender = database.prepare('PRAGMA table_info(profile_settings)').all().some(column => column.name === 'gender');
    if (hasGender) {
      database.exec(`
        UPDATE report_profile
        SET sex = lower(trim(profile_settings.gender))
        FROM profile_settings
        WHERE report_profile.id = profile_settings.id AND trim(report_profile.sex) = ''
          AND lower(trim(profile_settings.gender)) IN ('male', 'female');
        ALTER TABLE profile_settings DROP COLUMN gender;
      `);
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

function closeDatabase() {
  if (database) {
    database.close();
    database = undefined;
  }
}

function getSettings() {
  const row = database.prepare('SELECT height_feet, height_inches FROM profile_settings WHERE id = 1').get();
  const weight = database.prepare('SELECT date, pounds FROM daily_weight ORDER BY date DESC LIMIT 1').get();
  const reference = database.prepare('SELECT age, sex, activity_level FROM report_profile WHERE id = 1').get();
  return { age: normalizeAge(reference.age), sex: reference.sex, activityLevel: reference.activity_level,
    heightFeet: row.height_feet, heightInches: row.height_inches,
    latestWeight: weight ? { date: weight.date, pounds: weight.pounds } : null };
}

function getCalorieCalculator() {
  const select = database.prepare('SELECT revision, state_json FROM calorie_calculator WHERE profile_id = 1');
  let row = select.get();
  if (!row) {
    const initial = JSON.stringify(initialCalculatorState(getSettings()));
    database.prepare('INSERT OR IGNORE INTO calorie_calculator (profile_id, revision, state_json) VALUES (1, 0, ?)').run(initial);
    row = select.get();
  }
  return { revision: row.revision, state: JSON.parse(row.state_json) };
}

function saveCalorieCalculator({ state, revision }) {
  if (!Number.isSafeInteger(revision) || revision < 1) throw new Error('Invalid calculator revision.');
  const json = JSON.stringify(validateCalculatorState(state));
  // A final close-time write can reach the database ahead of an earlier edit.
  const updated = database.prepare(`UPDATE calorie_calculator SET revision = ?, state_json = ?
    WHERE profile_id = 1 AND revision < ? RETURNING revision`).get(revision, json, revision);
  return updated?.revision ?? getCalorieCalculator().revision;
}

function saveSettings(input) {
  if (!input) throw new Error('Enter profile settings.');
  const { goals = {} } = input;
  if (!goals || typeof goals !== 'object' || Array.isArray(goals)) throw new Error('Enter valid nutrition goals.');
  const current = getSettings();
  const rawAge = input.age === undefined ? current.age : input.age;
  const age = normalizeAge(rawAge);
  if (rawAge !== null && rawAge !== undefined && String(rawAge).trim() !== '' && age === null) throw new Error('Invalid age.');
  const sex = input.sex === undefined ? current.sex : input.sex;
  const activity = input.activityLevel === undefined ? current.activityLevel : input.activityLevel;
  if (activity !== '' && (typeof activity !== 'string' || !Object.hasOwn(activityLabels, activity))) throw new Error('Choose an activity level from the list.');
  if (age !== null && (!Number.isInteger(age) || age < 1 || age > 120)) throw new Error('Enter an age from 1 to 120, or leave it blank.');
  if (!['', 'male', 'female'].includes(sex)) throw new Error('Choose a sex from the list.');
  const { heightFeet: feet, heightInches: inches } = input;
  const blank = feet === null && inches === null;
  if (!blank && (!Number.isInteger(feet) || feet < 0 || feet > 9
      || typeof inches !== 'number' || !Number.isFinite(inches) || inches < 0 || inches >= 12
      || feet * 12 + inches <= 0)) {
    throw new Error('Enter height with 0–9 feet and inches from 0 to less than 12, or leave both blank.');
  }
  database.exec('BEGIN');
  try {
    database.prepare('UPDATE profile_settings SET height_feet = ?, height_inches = ? WHERE id = 1')
      .run(feet, inches);
    database.prepare('UPDATE report_profile SET age = ?, sex = ?, activity_level = ? WHERE id = 1')
      .run(age, sex, activity);
    for (const [metric, value] of Object.entries(goals)) saveGoal(metric, value);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
  return getSettings();
}

function getDashboard(selectedDate = new Date()) {
  const date = calendarDate(selectedDate);
  const goals = Object.fromEntries(database.prepare('SELECT metric, goal FROM nutrient_goals').all()
    .map(({ metric, goal }) => [metric, goal]));
  const totals = database.prepare('SELECT calories, protein, carbs, fat FROM daily_nutrients WHERE date = ?').get(date)
    ?? { calories: 0, protein: 0, carbs: 0, fat: 0 };
  for (const entry of getLog(date).entries) {
    totals.calories += entry.nutrients.calories ?? 0;
    totals.protein += entry.nutrients.protein ?? 0;
    totals.carbs += entry.nutrients.carbohydrates ?? 0;
    totals.fat += entry.nutrients.totalFat ?? 0;
  }
  return { date, goals, totals };
}

function saveGoal(metric, goal) {
  if (!['calories', 'protein', 'carbs', 'fat'].includes(metric)
      || typeof goal !== 'number' || !Number.isFinite(goal) || goal <= 0 || goal > 100000) {
    throw new Error('Enter a goal greater than 0 and no more than 100,000.');
  }
  database.prepare('INSERT INTO nutrient_goals (metric, goal) VALUES (?, ?) ON CONFLICT(metric) DO UPDATE SET goal = excluded.goal')
    .run(metric, goal);
  return goal;
}

function listFoods(source = 'my-food') {
  if (restaurantSources.has(source)) {
    return database.prepare("SELECT source || ':' || id AS id, brand, name FROM restaurant_foods WHERE source = ? ORDER BY name COLLATE NOCASE, id").all(source);
  }
  if (source !== 'my-food') throw new Error('Unknown food source.');
  return database.prepare('SELECT id, brand, name FROM foods ORDER BY name COLLATE NOCASE, brand COLLATE NOCASE, id').all();
}

function getFood(id) {
  const restaurantId = typeof id === 'string' && /^([a-z0-9-]+):([1-9]\d*)$/.exec(id);
  if (restaurantId && restaurantSources.has(restaurantId[1])) {
    const [, source, key] = restaurantId;
    const row = database.prepare('SELECT * FROM restaurant_foods WHERE source = ? AND id = ?').get(source, Number(key));
    if (!row) throw new Error('Food not found.');
    return { id, source, brand: row.brand, name: row.name, servingSize: row.serving_size,
      servingUnit: row.serving_unit, ...(row.nutrient_context_json && row.nutrient_context_json !== '{}' ? { nutrientContext: JSON.parse(row.nutrient_context_json) } : {}), nutrients: JSON.parse(row.nutrients_json), metadata: JSON.parse(row.metadata_json) };
  }
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid food ID.');
  const row = database.prepare('SELECT * FROM foods WHERE id = ?').get(id);
  if (!row) throw new Error('Food not found.');
  return { id: row.id, brand: row.brand, name: row.name, servingSize: row.serving_size,
    servingUnit: row.serving_unit, ...(row.nutrient_context_json && row.nutrient_context_json !== '{}' ? { nutrientContext: JSON.parse(row.nutrient_context_json) } : {}), nutrients: JSON.parse(row.nutrients_json) };
}

function createFood(input) {
  const food = validateFood(input);
  const result = database.prepare('INSERT INTO foods (brand, name, serving_size, serving_unit, nutrients_json, nutrient_context_json) VALUES (?, ?, ?, ?, ?, ?)')
    .run(food.brand, food.name, food.servingSize, food.servingUnit, JSON.stringify(food.nutrients), JSON.stringify(food.nutrientContext ?? {}));
  return getFood(Number(result.lastInsertRowid));
}

function updateFood(id, input) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid food ID.');
  const previous = getFood(id);
  const retained = {};
  if (input.servingSize === previous.servingSize && input.servingUnit === previous.servingUnit) for (const [key, context] of Object.entries(previous.nutrientContext ?? {})) if (input.nutrients?.[key] === previous.nutrients[key]) retained[key] = context;
  const food = validateFood({ ...input, nutrientContext: input.nutrientContext ?? retained });
  const result = database.prepare('UPDATE foods SET brand = ?, name = ?, serving_size = ?, serving_unit = ?, nutrients_json = ?, nutrient_context_json = ? WHERE id = ?')
    .run(food.brand, food.name, food.servingSize, food.servingUnit, JSON.stringify(food.nutrients), JSON.stringify(food.nutrientContext ?? {}), id);
  if (!result.changes) throw new Error('Food not found.');
  return getFood(id);
}

function deleteFood(id) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid food ID.');
  const result = database.prepare('DELETE FROM foods WHERE id = ?').run(id);
  if (!result.changes) throw new Error('Food not found.');
}

function logFood(id, amount, selectedDate = new Date()) {
  const food = getFood(id);
  if (food.servingSize === 0) throw new Error('The source lists a 0 g serving; gram-based logging is unavailable.');
  const portion = scaleFood(food, amount);
  return quickAddFood(portion, selectedDate);
}

function quickAddFood(input, selectedDate = new Date()) {
  const portion = validateFood(input);
  const date = calendarDate(selectedDate);
  const now = selectedDate instanceof Date ? selectedDate : new Date();
  // Store a snapshot so future food edits or deletion cannot change past meals.
  const result = database.prepare('INSERT INTO food_log (date, logged_at, brand, name, amount, unit, nutrients_json, nutrient_context_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(date, now.toISOString(), portion.brand, portion.name, portion.servingSize, portion.servingUnit, JSON.stringify(portion.nutrients), JSON.stringify(portion.nutrientContext ?? {}));
  return { id: Number(result.lastInsertRowid), date };
}

function getLog(selectedDate = new Date()) {
  const date = calendarDate(selectedDate);
  const entries = database.prepare('SELECT * FROM food_log WHERE date = ? ORDER BY logged_at DESC, id DESC').all(date)
    .map(row => ({ id: row.id, date: row.date, loggedAt: row.logged_at, brand: row.brand, name: row.name,
      amount: row.amount, unit: row.unit, ...(row.nutrient_context_json && row.nutrient_context_json !== '{}' ? { nutrientContext: JSON.parse(row.nutrient_context_json) } : {}), nutrients: JSON.parse(row.nutrients_json) }));
  return { date, entries };
}

function deleteLogEntry(id) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid log entry ID.');
  const result = database.prepare('DELETE FROM food_log WHERE id = ?').run(id);
  if (!result.changes) throw new Error('Log entry not found.');
}

function getCalorieGoal() {
  return database.prepare("SELECT goal FROM nutrient_goals WHERE metric = 'calories'").get().goal;
}

function getWeeklyStatistics(selectedDate = new Date()) {
  const date = calendarDate(selectedDate);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const startDate = shiftDate(date, -((weekday + 6) % 7));
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = shiftDate(startDate, index);
    return { date: day, calories: getDashboard(day).totals.calories };
  });
  const total = days.reduce((sum, day) => sum + day.calories, 0);
  return { startDate, endDate: days[6].date, days, total, average: total / 7, calorieGoal: getCalorieGoal() };
}

function getWeight(selectedDate = new Date()) {
  const date = calendarDate(selectedDate);
  return { date, pounds: database.prepare('SELECT pounds FROM daily_weight WHERE date = ?').get(date)?.pounds ?? null };
}

function saveWeight(selectedDate, pounds) {
  const date = calendarDate(selectedDate);
  if (typeof pounds !== 'number' || !Number.isFinite(pounds) || pounds <= 0 || pounds > 10000) {
    throw new Error('Enter a weight greater than 0 and no more than 10,000 lb.');
  }
  database.prepare('INSERT INTO daily_weight (date, pounds) VALUES (?, ?) ON CONFLICT(date) DO UPDATE SET pounds = excluded.pounds')
    .run(date, pounds);
  return { date, pounds };
}

function getMonthlyStatistics(selectedDate = new Date()) {
  const date = calendarDate(selectedDate);
  const startDate = `${date.slice(0, 7)}-01`;
  const end = new Date(`${startDate}T12:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + 1);
  end.setUTCDate(0);
  const days = Array.from({ length: end.getUTCDate() }, (_, index) => {
    const day = shiftDate(startDate, index);
    return { date: day, calories: getDashboard(day).totals.calories, weight: getWeight(day).pounds };
  });
  return { startDate, endDate: days.at(-1).date, days, calorieGoal: getCalorieGoal() };
}

module.exports = { openDatabase, closeDatabase, getSettings, saveSettings, getCalorieCalculator, saveCalorieCalculator, getDashboard, saveGoal, torontoDate, listFoods, getFood, createFood, updateFood, deleteFood, logFood, quickAddFood, getLog, deleteLogEntry, getWeeklyStatistics, getWeight, saveWeight, getMonthlyStatistics };
