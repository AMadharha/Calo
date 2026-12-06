const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const api = require('../src/database');
const { importRestaurant } = require('../src/restaurant-import');
const { migrateServingUnits } = require('../src/serving-migration');

test('Pizza Pizza imports the catalog and scales slices, half-orders, and gram portions', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-pizza-pizza-'));
  try {
    api.openDatabase(directory);
    const items = api.listFoods('pizza-pizza');
    assert.equal(items.length, 174);
    const find = name => api.getFood(items.find(item => item.name === name).id);
    const pepperoni = find('Pepperoni Pizza (Small)');
    assert.equal(pepperoni.servingSize, 1);
    assert.equal(pepperoni.servingUnit, 'serving');
    assert.equal(pepperoni.nutrients.calories, 210);
    assert.match(pepperoni.metadata.servingNotes, /1\/6 of a 10-inch pizza/);
    assert.match(pepperoni.metadata.sourceUrl, /pizzapizza\.ca/);
    const poutine = find('Large Poutine');
    assert.equal(poutine.servingSize, 1);
    assert.match(poutine.metadata.servingNotes, /Half of the large order/);
    assert.equal(find('Donair Poutine').metadata.regionalOrLimitedTime, true);
    const sauce = find('Creamy Garlic Sauce (1 oz)');
    assert.equal(sauce.servingSize, 28.35);
    assert.equal(sauce.servingUnit, 'g');
    assert.equal(find('Creamy Garlic Dip Cup').nutrients.protein, null);

    const date = '2026-12-03';
    api.logFood(pepperoni.id, 2, date);
    api.logFood(poutine.id, 2, date);
    api.logFood(sauce.id, 14.175, date);
    const logged = new Map(api.getLog(date).entries.map(entry => [entry.name, entry.nutrients.calories]));
    assert.equal(logged.get(pepperoni.name), 420);
    assert.equal(logged.get(poutine.name), 930);
    assert.equal(logged.get(sauce.name), 90);
    api.closeDatabase();
    api.openDatabase(directory);
    assert.deepEqual(api.listFoods('pizza-pizza'), items);
    assert.equal(api.getLog(date).entries.length, 3);
  } finally {
    api.closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-pizza-pizza-'));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Popeyes imports all Canadian menu entries and logs scaled portions', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-popeyes-'));
  try {
    api.openDatabase(directory);
    const items = api.listFoods('popeyes');
    assert.equal(items.length, 67);
    const find = name => api.getFood(items.find(item => item.name === name).id);
    const wings = find('Ghost Pepper Wings');
    assert.equal(wings.servingSize, 1);
    assert.equal(wings.servingUnit, 'serving');
    assert.equal(wings.nutrients.calories, 450);
    assert.equal(wings.nutrients.vitaminD, null);
    assert.match(wings.metadata.servingNotes, /6 pieces/);
    assert.equal(wings.metadata.market, 'CA');
    assert.equal(wings.metadata.sourceEdition, '2025-11');

    const shrimp = find('Popcorn Shrimp');
    assert.equal(shrimp.servingSize, 113.4);
    assert.equal(shrimp.servingUnit, 'g');
    const drink = find('Diet Coke (Medium)');
    assert.equal(drink.servingUnit, 'serving');
    assert.equal(drink.nutrients.calories, 0);

    const date = '2026-12-05';
    api.logFood(wings.id, 0.5, date);
    api.logFood(shrimp.id, 56.7, date);
    const logged = api.getLog(date).entries;
    assert.deepEqual(logged.map(entry => [entry.amount, entry.unit, entry.nutrients.calories]),
      [[56.7, 'g', 225], [0.5, 'serving', 225]]);
    api.closeDatabase();
    api.openDatabase(directory);
    assert.deepEqual(api.listFoods('popeyes'), items);
    assert.deepEqual(api.getLog(date).entries, logged);
  } finally {
    api.closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-popeyes-'));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('KFC imports Canadian portions and preserves volumes and source notes', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-kfc-'));
  try {
    api.openDatabase(directory);
    const items = api.listFoods('kfc');
    assert.equal(items.length, 95);
    const find = name => api.getFood(items.find(item => item.name === name).id);
    const wings = find('Hot Wings (10 pc)');
    assert.equal(wings.servingSize, 1);
    assert.equal(wings.servingUnit, 'serving');
    assert.match(wings.metadata.servingNotes, /10 wings/);

    const cheese = find('Cheese');
    assert.equal(cheese.servingUnit, 'serving');
    assert.match(cheese.metadata.servingNotes, /1 slice/);
    assert.match(find('Original Recipe Tender').metadata.sourceNotes, /range midpoints/);

    const pepsi = find('Pepsi (591 mL)');
    assert.equal(pepsi.servingSize, 591);
    assert.equal(pepsi.servingUnit, 'ml');
    assert.equal(pepsi.nutrients.vitaminD, null);

    const date = '2026-12-05';
    api.logFood(wings.id, 0.5, date);
    api.logFood(pepsi.id, 295.5, date);
    const logged = api.getLog(date).entries;
    assert.deepEqual(logged.map(entry => [entry.unit, entry.nutrients.calories]),
      [['ml', 125], ['serving', 380]]);
    api.closeDatabase();
    api.openDatabase(directory);
    assert.deepEqual(api.listFoods('kfc'), items);
    assert.deepEqual(api.getLog(date).entries, logged);
  } finally {
    api.closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-kfc-'));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Dairy Queen imports whole and fractional portions, preserving missing values and flags', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-dairy-queen-'));
  try {
    api.openDatabase(directory);
    const items = api.listFoods('dairy-queen');
    assert.equal(items.length, 321);
    const find = name => api.getFood(items.find(item => item.name === name).id);
    const cake = find('Oreo Blizzard Cake, 8"');
    const pack = find('Dilly Bar - 6 Pack - Manufactured');
    const slice = find('DQ Treatzza Pizza - Choco Brownie - Slice');
    const whole = find('DQ Treatzza Pizza - Choco Brownie - Whole Pizza');
    for (const item of [cake, pack, slice, whole]) {
      assert.equal(item.servingSize, 1);
      assert.equal(item.servingUnit, 'serving');
    }
    assert.match(cake.metadata.servingNotes, /whole cake/);
    assert.match(pack.metadata.servingNotes, /full 6-pack/);
    assert.deepEqual([slice.nutrients.calories, whole.nutrients.calories], [180, 1430]);
    const skor = find('DQ Treatzza Pizza - Skor - Whole Pizza');
    assert.equal(skor.nutrients.totalFat, null);
    assert.match(skor.metadata.sourceNotes, /omits total fat/);
    const blizzard = find("Peanut Butter Blossom made with HERSHEY'S MINI KISSES Blizzard Treat - Mini");
    assert.equal(blizzard.metadata.regionalOrLimitedTime, true);
    assert.equal(cake.metadata.regionalOrLimitedTime, null);

    const date = '2026-12-05';
    api.logFood(cake.id, 0.25, date);
    api.logFood(pack.id, 1 / 6, date);
    const logged = api.getLog(date).entries;
    assert.deepEqual(logged.map(entry => entry.nutrients.calories), [185, 1187.5]);
    api.closeDatabase();
    api.openDatabase(directory);
    assert.deepEqual(api.listFoods('dairy-queen'), items);
    assert.deepEqual(api.getLog(date).entries, logged);
  } finally {
    api.closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-dairy-queen-'));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Little Caesars imports per-slice pizzas, full side orders, and package portions', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-little-caesars-'));
  try {
    api.openDatabase(directory);
    const items = api.listFoods('little-caesars');
    assert.equal(items.length, 115);
    const find = name => api.getFood(items.find(item => item.name === name).id);
    const pizza = find('Pepperoni Pizza - Medium 12"');
    const bread = find('Crazy Bread');
    const cookies = find('Little Caesars Cookies');
    for (const item of [pizza, bread, cookies]) {
      assert.equal(item.servingSize, 1);
      assert.equal(item.servingUnit, 'serving');
    }
    assert.equal(pizza.nutrients.calories, 202.5);
    assert.match(pizza.metadata.sourceNotes, /Nutrients divided by 8/);
    assert.match(bread.metadata.servingNotes, /order of 8 pieces/);
    assert.equal(cookies.nutrients.fiber, null);
    assert.match(cookies.metadata.sourceNotes, /less than 1 g of fibre/);

    const date = '2026-12-05';
    api.logFood(pizza.id, 2, date);
    api.logFood(bread.id, 0.5, date);
    const logged = api.getLog(date).entries;
    assert.deepEqual(logged.map(entry => entry.nutrients.calories), [395, 405]);
    api.closeDatabase();
    api.openDatabase(directory);
    assert.deepEqual(api.listFoods('little-caesars'), items);
    assert.deepEqual(api.getLog(date).entries, logged);
  } finally {
    api.closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-little-caesars-'));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Dominos imports complete pizzas, ingredient portions, and fractional orders', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-dominos-'));
  try {
    api.openDatabase(directory);
    const items = api.listFoods('dominos');
    assert.equal(items.length, 719);
    const find = name => api.getFood(items.find(item => item.name === name).id);
    const pizza = find('Cheese Pizza - Personal 6" Hand Tossed');
    const crust = find('Crust - Small 10" Crunchy Thin');
    const bread = find('Cheesy Bread');
    const fries = find('Large French Fries');
    for (const item of [pizza, crust, bread, fries]) {
      assert.equal(item.servingSize, 1);
      assert.equal(item.servingUnit, 'serving');
    }
    assert.match(pizza.metadata.servingNotes, /2 slices/);
    assert.match(crust.metadata.servingNotes, /1\/4 pizza/);
    assert.match(crust.metadata.sourceNotes, /Ingredient amount/);
    assert.match(bread.metadata.servingNotes, /2 pieces/);
    assert.match(fries.metadata.servingNotes, /1\/2 order/);

    const date = '2026-12-05';
    api.logFood(pizza.id, 0.5, date);
    api.logFood(fries.id, 2, date);
    const logged = api.getLog(date).entries;
    assert.deepEqual(logged.map(entry => entry.nutrients.calories), [1200, 127.5]);
    api.closeDatabase();
    api.openDatabase(directory);
    assert.deepEqual(api.listFoods('dominos'), items);
    assert.deepEqual(api.getLog(date).entries, logged);
  } finally {
    api.closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-dominos-'));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Taco Bell imports all portions and preserves drink and packet descriptions', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-tacobell-'));
  try {
    api.openDatabase(directory);
    const items = api.listFoods('tacobell');
    assert.equal(items.length, 111);
    const griller = api.getFood(items.find(item => item.name === 'Beefy Potato Loaded Griller').id);
    assert.equal(griller.servingSize, 201);
    assert.equal(griller.nutrients.calories, 520);
    api.logFood(griller.id, 100.5, '2026-12-02');
    assert.equal(api.getLog('2026-12-02').entries[0].nutrients.calories, 260);
    const drink = api.getFood(items.find(item => item.name === 'Pink Lemonade Baja Blast (16 oz)').id);
    assert.equal(drink.servingUnit, 'serving');
    assert.equal(drink.servingSize, 1);
    assert.match(drink.metadata.servingNotes, /16 fl oz/);
    const packet = items.map(item => api.getFood(item.id)).find(item => /packet/.test(item.metadata.servingNotes));
    assert.ok(packet);
    assert.equal(packet.servingUnit, 'serving');
    assert.equal(packet.servingSize, 1);
    assert.throws(() => api.deleteFood(griller.id));
    api.closeDatabase(); api.openDatabase(directory);
    assert.deepEqual(api.listFoods('tacobell'), items);
  } finally {
    api.closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-tacobell-'));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('McDonalds imports grams and mL, logs scaled portions, and keeps IDs on reimport', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-mcdonalds-'));
  try {
    api.openDatabase(directory);
    const items = api.listFoods('mcdonalds');
    assert.equal(items.length, 95);
    const burger = api.getFood(items.find(item => item.name === 'Big Tasty').id);
    assert.equal(burger.servingSize, 262);
    assert.equal(burger.servingUnit, 'g');
    assert.equal(burger.nutrients.calories, 620);
    assert.equal(burger.nutrients.potassium, 450);
    assert.equal(burger.nutrients.addedSugars, null);
    assert.match(burger.metadata.sourceUrl, /mcdonalds.com/);
    const dessert = api.getFood(items.find(item => item.name === 'Everything Sundae McFlurry - Regular').id);
    assert.equal(dessert.servingUnit, 'ml');
    assert.equal(dessert.servingSize, 355);
    api.logFood(burger.id, 131, '2026-12-02');
    api.logFood(dessert.id, 177.5, '2026-12-02');
    const entries = api.getLog('2026-12-02').entries;
    assert.equal(entries.find(entry => entry.unit === 'g').nutrients.calories, 310);
    assert.equal(entries.find(entry => entry.unit === 'ml').nutrients.calories, 360);
    assert.throws(() => api.updateFood(burger.id, burger));
    assert.throws(() => api.deleteFood(burger.id));
    assert.throws(() => api.getFood(burger.id.replace('mcdonalds:', 'wendys:')));
    api.closeDatabase();
    api.openDatabase(directory);
    assert.deepEqual(api.listFoods('mcdonalds'), items);
    assert.equal(api.listFoods('subway').length, 67);
    assert.equal(api.listFoods('wendys').length, 56);
    assert.equal(api.getLog('2026-12-02').entries.length, 2);
  } finally {
    api.closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-mcdonalds-'));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Wendys imports, scales servings, preserves metadata, and updates without duplicates', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-restaurants-'));
  try {
    const db = api.openDatabase(directory);
    const items = api.listFoods('wendys');
    assert.equal(items.length, 56);
    const item = api.getFood(items.find(item => item.name === 'Maple Sriracha Baconator').id);
    assert.equal(item.servingUnit, 'serving');
    assert.equal(item.servingSize, 1);
    assert.equal(item.nutrients.calories, 950);
    assert.equal(item.nutrients.potassium, null);
    assert.equal(item.metadata.regionalOrLimitedTime, true);
    assert.match(item.metadata.sourceUrl, /wendys.com/);
    api.logFood(item.id, 0.5, '2026-12-02');
    assert.equal(api.getLog('2026-12-02').entries[0].nutrients.calories, 475);
    assert.equal(api.getLog('2026-12-02').entries[0].unit, 'serving');
    assert.throws(() => api.updateFood(item.id, item));
    assert.throws(() => api.deleteFood(item.id));
    assert.throws(() => api.getFood(item.id.replace('wendys:', 'subway:')));
    const file = path.join(directory, 'update.csv');
    const original = readFileSync(path.join(__dirname, '../fast_food_data/wendys.csv'), 'utf8');
    writeFileSync(file, original.replace(',950,59,', ',960,59,'));
    importRestaurant(db, file, { source: 'wendys' });
    assert.equal(api.getFood(item.id).nutrients.calories, 960);
    assert.equal(api.listFoods('wendys').length, 56);
    assert.equal(api.getLog('2026-12-02').entries[0].nutrients.calories, 475);
    writeFileSync(file, original.replace(',950,59,', ',invalid,59,'));
    assert.throws(() => importRestaurant(db, file, { source: 'wendys' }), /row 2/);
    assert.equal(api.getFood(item.id).nutrients.calories, 960);
    api.closeDatabase();
    api.openDatabase(directory);
    assert.deepEqual(api.listFoods('wendys'), items);
    assert.equal(api.getLog('2026-12-02').entries.length, 1);
  } finally {
    api.closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-restaurants-'));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('legacy unit migration preserves all rows, IDs, constraints, and log index', () => {
  const db = new DatabaseSync(':memory:');
  try {
    // Use the application's table definitions with the pre-serving unit constraint.
    const source = readFileSync(path.join(__dirname, '../src/database.js'), 'utf8');
    const schema = source.split('database.exec(`')[1].split('`);')[0];
    db.exec(schema.replaceAll("'g', 'ml', 'serving'", "'g', 'ml'"));
    db.exec(`INSERT INTO foods VALUES (3, 'Mine', 'Lunch', 100, 'g', '{}');
      INSERT INTO restaurant_foods VALUES (7, 'subway', 'old-key', 'Subway', 'Bread', 71, 'g', '{}', '{}');
      INSERT INTO food_log VALUES (9, '2026-12-01', '2026-12-01T12:00:00Z', 'Mine', 'Lunch', 50, 'g', '{}');`);
    const tables = ['foods', 'restaurant_foods', 'food_log'];
    const before = tables.map(table => db.prepare(`SELECT * FROM ${table}`).all());
    migrateServingUnits(db);
    migrateServingUnits(db);
    assert.deepEqual(tables.map(table => db.prepare(`SELECT * FROM ${table}`).all()), before);
    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE name = 'food_log_date'").get());
    db.exec("INSERT INTO food_log VALUES (10, '2026-12-02', 'now', 'Wendys', 'Burger', 0.5, 'serving', '{}')");
    assert.throws(() => db.exec("UPDATE food_log SET unit = 'oz'"));
    assert.throws(() => db.exec("INSERT INTO restaurant_foods SELECT * FROM restaurant_foods"));
  } finally { db.close(); }
});
