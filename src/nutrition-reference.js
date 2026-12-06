// Health Canada adult food-label Daily Values and energy requirement equations.
const { poundsToKilograms, inchesToCentimetres } = require('./units');
const sources = [
  ['Health Canada label Daily Values', 'https://www.canada.ca/en/health-canada/services/technical-documents-labelling-requirements/table-daily-values/nutrition-labelling.html'],
  ['Health Canada energy requirement equations', 'https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/equations-estimate-energy-requirement.html'],
];
const dailyValues = { vitaminA: 900, vitaminC: 90, vitaminD: 20, calcium: 1300, iron: 18 };
const male19To30Recommendations = { vitaminA: 900, vitaminC: 90, vitaminD: 15, calcium: 1000, iron: 8 };
const dietaryReferenceSource = ['Health Canada dietary reference intake tables', 'https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables.html'];
const labelBenchmarks = {
  totalFat: { kind: 'limit', value: 75 },
  saturatedAndTransFat: { kind: 'limit', value: 20 },
  fiber: { kind: 'intake', value: 28 },
  sugars: { kind: 'limit', value: 100 },
  cholesterol: { kind: 'limit', value: 300 },
  sodium: { kind: 'limit', value: 2300 },
  potassium: { kind: 'intake', value: 3400 },
};
const activityLabels = { inactive: 'Inactive', 'low-active': 'Low active', active: 'Active', 'very-active': 'Very active' };
// Health Canada adult EER coefficients: intercept, age in years, height in cm, weight in kg.
const energyEquations = {
  male: {
    inactive: [753.07, -10.83, 6.50, 14.10],
    'low-active': [581.47, -10.83, 8.30, 14.94],
    active: [1004.82, -10.83, 6.52, 15.91],
    'very-active': [-517.88, -10.83, 15.61, 19.11],
  },
  female: {
    inactive: [584.90, -7.01, 5.72, 11.71],
    'low-active': [575.77, -7.01, 6.60, 12.14],
    active: [710.25, -7.01, 6.54, 12.34],
    'very-active': [511.83, -7.01, 9.07, 12.56],
  },
};

function assessMaintenance(profile) {
  const { age, sex, activityLevel, heightFeet, heightInches, latestWeight } = profile;
  const ageIneligible = age !== null && age < 19;
  const cm = [heightFeet, heightInches].every(Number.isFinite) ? inchesToCentimetres(heightFeet * 12 + heightInches) : 0;
  const kg = Number.isFinite(latestWeight?.pounds) ? poundsToKilograms(latestWeight.pounds) : 0;
  const missingSettings = [
    [age === null, 'age'],
    [!Object.hasOwn(energyEquations, sex), 'sex'],
    [cm <= 0, 'height'],
    [!Object.hasOwn(activityLabels, activityLevel), 'activity level'],
  ].filter(([missing]) => missing).map(([, label]) => label);
  const missingWeight = kg <= 0;
  if (ageIneligible || missingSettings.length || missingWeight) {
    return { estimate: null, ageIneligible, missingSettings, missingWeight };
  }
  const [base, perYear, perCm, perKg] = energyEquations[sex][activityLevel];
  return { estimate: base + perYear * age + perCm * cm + perKg * kg, ageIneligible, missingSettings, missingWeight };
}

module.exports = { sources, dailyValues, male19To30Recommendations, dietaryReferenceSource, labelBenchmarks, activityLabels, assessMaintenance };
