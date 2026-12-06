// Shared by the main process and the local renderer.
((root) => {
  const { formatInputNumber } = typeof module !== 'undefined' && module.exports ? require('./number-format') : root.CaloNumber;
  const nutrients = [
    ['calories', 'Calories'], ['protein', 'Protein (g)'], ['carbohydrates', 'Carbohydrates (g)'],
    ['totalFat', 'Total Fat (g)'], ['saturatedFat', 'Saturated Fat (g)', true],
    ['polyunsaturatedFat', 'Polyunsaturated Fat (g)', true],
    ['monounsaturatedFat', 'Monounsaturated Fat (g)', true], ['transFat', 'Trans Fat (g)', true],
    ['cholesterol', 'Cholesterol (mg)'], ['sodium', 'Sodium (mg)'], ['potassium', 'Potassium (mg)'],
    ['fiber', 'Fiber (g)'], ['sugars', 'Sugars (g)'], ['addedSugars', 'Added Sugars (g)'],
    ['sugarAlcohols', 'Sugar Alcohols (g)'], ['vitaminA', 'Vitamin A (%)'],
    ['vitaminC', 'Vitamin C (%)'], ['calcium', 'Calcium (%)'], ['iron', 'Iron (%)'],
    ['vitaminD', 'Vitamin D (%)'],
  ].map(([key, label, indented = false]) => ({ key, label, indented }));

  function validateFood(food) {
    if (!food || typeof food !== 'object') throw new Error('Enter the food details.');
    if (typeof food.name !== 'string' || !food.name.trim() || food.name.trim().length > 200) {
      throw new Error('Enter a food name of up to 200 characters.');
    }
    if (typeof food.brand !== 'string' || food.brand.trim().length > 200) {
      throw new Error('Brand must be no more than 200 characters.');
    }
    if (typeof food.servingSize !== 'number' || !Number.isFinite(food.servingSize)
        || food.servingSize <= 0 || food.servingSize > 1000000) {
      throw new Error('Serving size must be greater than 0 and no more than 1,000,000.');
    }
    if (!['g', 'ml', 'serving'].includes(food.servingUnit)) throw new Error('Choose grams, millilitres, or servings.');
    const values = {};
    for (const { key, label } of nutrients) {
      const value = food.nutrients?.[key];
      if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e9)) {
        throw new Error(`${label} must be blank or a number between 0 and 1,000,000,000.`);
      }
      values[key] = value;
    }
    const nutrientContext = {};
    for (const [key, unit] of Object.entries({ vitaminA: 'µg RAE', vitaminC: 'mg', calcium: 'mg', iron: 'mg', vitaminD: 'µg' })) {
      const context = food.nutrientContext?.[key];
      if (!context) continue;
      if (context.unit !== unit || typeof context.provenance !== 'string' || !context.provenance.trim()) throw new Error(`${key} requires documented provenance and units.`);
      for (const field of ['absolute', 'dailyValue', 'preformed']) {
        if (context[field] !== undefined && (typeof context[field] !== 'number' || !Number.isFinite(context[field]) || context[field] < 0 || (field === 'dailyValue' && context[field] === 0))) throw new Error(`Invalid ${key} ${field}.`);
      }
      nutrientContext[key] = JSON.parse(JSON.stringify({ ...context, original: context.original ?? {
        absolute: context.absolute, dailyValue: context.dailyValue, preformed: context.preformed,
        labelPercent: values[key], servingSize: food.servingSize, servingUnit: food.servingUnit, unit,
      } }));
    }
    return { ...(Object.keys(nutrientContext).length ? { nutrientContext } : {}), name: food.name.trim(), brand: food.brand.trim(), servingSize: food.servingSize,
      servingUnit: food.servingUnit, nutrients: values };
  }

  function scale(food, amount, round) {
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
      throw new Error('Enter an amount greater than 0 and no more than 1,000,000.');
    }
    const normalized = validateFood(food);
    const factor = amount / normalized.servingSize;
    for (const context of Object.values(normalized.nutrientContext ?? {})) {
      for (const field of ['absolute', 'preformed']) if (context[field] !== undefined) context[field] *= factor;
    }
    for (const { key } of nutrients) {
      const value = normalized.nutrients[key];
      if (value !== null) normalized.nutrients[key] = round(value * factor);
    }
    normalized.servingSize = amount;
    return validateFood(normalized);
  }

  function scaleFood(food, amount) { return scale(food, amount, value => Number(value.toFixed(6))); }
  function normalizeFood(food) { return scale(food, 100, value => Number(formatInputNumber(value))); }

  const api = { nutrients, validateFood, normalizeFood, scaleFood };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CaloFood = api;
})(globalThis);
