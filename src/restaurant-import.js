const { readFileSync } = require('node:fs');
const { nutrients, validateFood } = require('./food-model');
const { parseCsv } = require('./csv');

const columns = {
  calories: 'calories_kcal', protein: 'protein_g', carbohydrates: 'total_carbohydrate_g',
  totalFat: 'total_fat_g', saturatedFat: 'saturated_fat_g', transFat: 'trans_fat_g',
  polyunsaturatedFat: 'polyunsaturated_fat_g', monounsaturatedFat: 'monounsaturated_fat_g',
  cholesterol: 'cholesterol_mg', sodium: 'sodium_mg', potassium: 'potassium_mg',
  fiber: 'dietary_fiber_g', sugars: 'sugars_g', addedSugars: 'added_sugars_g',
  sugarAlcohols: 'sugar_alcohols_g', vitaminA: 'vitamin_a_pct_dv', vitaminC: 'vitamin_c_pct_dv',
  calcium: 'calcium_pct_dv', iron: 'iron_pct_dv', vitaminD: 'vitamin_d_pct_dv',
};

function readRestaurantFoods(filePath, { source, adaptRow = row => row } = {}) {
  const keys = new Set();
  return parseCsv(readFileSync(filePath, 'utf8')).map((original, index) => {
    const row = adaptRow(original);
    try {
      for (const column of ['source', 'external_key', 'brand', 'market', 'item_name', 'serving_size', 'serving_unit']) {
        if (!row[column]?.trim()) throw new Error(`Missing value: ${column}`);
      }
      const catalog = source ?? row.source.trim();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(catalog)) throw new Error('Invalid source identifier.');
      const size = Number(row.serving_size);
      if (!Number.isFinite(size) || size < 0) throw new Error('Invalid serving size.');
      const values = Object.fromEntries(nutrients.map(({ key }) => {
        const raw = row[columns[key]]?.trim() ?? '';
        return [key, raw === '' ? null : Number(raw)];
      }));
      const food = validateFood({ brand: row.brand, name: row.item_name,
        nutrientContext: row.nutrient_context_json?.trim() ? JSON.parse(row.nutrient_context_json) : undefined, servingSize: size || 1, servingUnit: row.serving_unit.trim().toLowerCase(), nutrients: values });
      food.servingSize = size;
      const externalKey = row.external_key.trim();
      const key = JSON.stringify([catalog, externalKey]);
      if (keys.has(key)) throw new Error(`Duplicate item: ${externalKey}`);
      keys.add(key);
      const limited = row.regional_or_limited_time?.trim().toLowerCase() ?? '';
      if (!['', 'true', 'false'].includes(limited)) throw new Error('Invalid regional_or_limited_time.');
      return { ...food, source: catalog, externalKey, metadata: {
        market: row.market, section: row.section, subcategory: row.subcategory,
        servingNotes: row.serving_notes, sourceNotes: row.source_notes,
        sourceEdition: row.source_edition, sourceFile: row.source_file,
        sourcePage: row.source_page, sourceUrl: row.source_url, sourceLabel: row.source,
        regionalOrLimitedTime: limited === '' ? null : limited === 'true',
      } };
    } catch (error) { throw new Error(`${filePath}, row ${index + 2}: ${error.message}`); }
  });
}

function importRestaurant(database, filePath, options) {
  const foods = readRestaurantFoods(filePath, options);
  const insert = database.prepare(`INSERT INTO restaurant_foods
    (source, external_key, brand, name, serving_size, serving_unit, nutrients_json, metadata_json, nutrient_context_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(source, external_key) DO UPDATE SET
      brand = excluded.brand, name = excluded.name, serving_size = excluded.serving_size,
      serving_unit = excluded.serving_unit, nutrients_json = excluded.nutrients_json, metadata_json = excluded.metadata_json,
      nutrient_context_json = CASE WHEN excluded.nutrient_context_json = '{}' AND restaurant_foods.nutrients_json = excluded.nutrients_json
        AND restaurant_foods.serving_size = excluded.serving_size AND restaurant_foods.serving_unit = excluded.serving_unit
        THEN restaurant_foods.nutrient_context_json ELSE excluded.nutrient_context_json END`);
  database.exec('BEGIN');
  try {
    for (const food of foods) insert.run(food.source, food.externalKey, food.brand, food.name,
      food.servingSize, food.servingUnit, JSON.stringify(food.nutrients), JSON.stringify(food.metadata), JSON.stringify(food.nutrientContext ?? {}));
    database.exec('COMMIT');
  } catch (error) { database.exec('ROLLBACK'); throw error; }
  return foods.length;
}

module.exports = { readRestaurantFoods, importRestaurant };
