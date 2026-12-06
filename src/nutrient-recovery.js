const { scaleFood, nutrients } = require('./food-model');
// Never identify a source from a brand/suffix. A unique full nutrition/portion
// fingerprint plus documented nutrient provenance is required for legacy recovery.
function matchingContext(entry, candidates) {
  const matches = candidates.filter(food => food.name === entry.name && food.brand === entry.brand
    && food.servingUnit === entry.unit && food.servingSize > 0).map(food => {
    const portion = scaleFood(food, entry.amount);
    return nutrients.every(({key}) => portion.nutrients[key] === entry.nutrients[key]
      || (typeof portion.nutrients[key] === 'number' && typeof entry.nutrients[key] === 'number'
        && Math.abs(portion.nutrients[key] - entry.nutrients[key]) < 0.000001)) ? portion : null;
  }).filter(Boolean);
  if (matches.length !== 1 || !matches[0].nutrientContext) return null;
  return matches[0].nutrientContext;
}
function recoverStoredContexts(db) {
  const candidates = ['foods', 'restaurant_foods'].flatMap(table => db.prepare(`SELECT * FROM ${table}`).all()
    .map(row => ({ name: row.name, brand: row.brand, servingSize: row.serving_size, servingUnit: row.serving_unit,
      nutrients: JSON.parse(row.nutrients_json), nutrientContext: JSON.parse(row.nutrient_context_json) })));
  const update = db.prepare('UPDATE food_log SET nutrient_context_json = ? WHERE id = ?');
  for (const row of db.prepare("SELECT * FROM food_log WHERE nutrient_context_json = '{}'").all()) {
    const context = matchingContext({ ...row, nutrients: JSON.parse(row.nutrients_json) }, candidates);
    if (context) update.run(JSON.stringify(context), row.id);
  }
}
module.exports = { matchingContext, recoverStoredContexts };
