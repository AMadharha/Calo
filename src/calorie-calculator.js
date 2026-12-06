((root) => {
  const { poundsToKilograms, kilogramsToPounds, inchesToCentimetres, centimetresToInches } =
    typeof module !== 'undefined' && module.exports ? require('./units') : root.CaloUnits;
  const activities = {
    'bmr-only': 1,
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.465,
    active: 1.55,
    'very-active': 1.725,
    'extra-active': 1.9,
  };
  const profileActivities = { inactive: 'sedentary', 'low-active': 'light', active: 'active', 'very-active': 'very-active' };
  const formulas = ['mifflin', 'harris-benedict', 'katch-mcardle'];
  const unitSystems = ['us', 'metric'];
  const sexes = ['male', 'female'];
  const weeklyRates = { us: ['0.5 lb', '1 lb', '2 lb'], metric: ['0.25 kg', '0.5 kg', '1 kg'] };
  const calorieOffsets = [250, 500, 1000];
  const text = value => value == null ? '' : String(value);
  const positive = value => Number.isFinite(value) && value > 0;
  const validFeet = value => Number.isInteger(value) && value >= 0;
  const validInches = value => Number.isFinite(value) && value >= 0 && value < 12;

  function number(value) {
    return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) ? Number(value) : NaN;
  }

  function initialCalculatorState(profile) {
    return {
      units: 'us', age: text(profile.age), sex: sexes.includes(profile.sex) ? profile.sex : '',
      height: { units: 'us', feet: text(profile.heightFeet), inches: text(profile.heightInches) },
      weight: { units: 'us', value: text(profile.latestWeight?.pounds) },
      activity: Object.hasOwn(profileActivities, profile.activityLevel) ? profileActivities[profile.activityLevel] : 'sedentary',
      formula: 'mifflin', bodyFatPercent: text(profile.bodyFatPercent),
    };
  }

  function validateCalculatorState(state) {
    const { units, age, sex, height, weight, activity, formula, bodyFatPercent } = state ?? {};
    if (!unitSystems.includes(units) || !unitSystems.includes(height?.units) || !unitSystems.includes(weight?.units)
        || !['', ...sexes].includes(sex) || !Object.hasOwn(activities, activity) || !formulas.includes(formula)) {
      throw new Error('Invalid calculator settings.');
    }
    const heightInputs = height.units === 'metric' ? { cm: height.cm } : { feet: height.feet, inches: height.inches };
    if (![age, bodyFatPercent, weight.value, ...Object.values(heightInputs)].every(value => typeof value === 'string' && value.length <= 64)) {
      throw new Error('Invalid calculator inputs.');
    }
    return { units, age, sex, height: { units: height.units, ...heightInputs },
      weight: { units: weight.units, value: weight.value }, activity, formula, bodyFatPercent };
  }

  function heightInCentimetres(height) {
    if (height.units === 'metric') return number(height.cm);
    const feet = number(height.feet);
    const inches = number(height.inches);
    return validFeet(feet) && validInches(inches) ? inchesToCentimetres(feet * 12 + inches) : NaN;
  }

  // The last edited measurement stays in its original units. Switching display
  // units only projects the inputs, so repeated conversions never change it.
  function heightInputs(height, units) {
    if (height.units === units) return height;
    const cm = heightInCentimetres(height);
    if (units === 'metric') return { units, cm: positive(cm) ? text(cm) : '' };
    if (!positive(cm)) return { units, feet: '', inches: '' };
    const totalInches = centimetresToInches(cm);
    const feet = Math.floor(totalInches / 12);
    return { units, feet: text(feet), inches: text(totalInches % 12) };
  }

  function weightInput(weight, units) {
    if (weight.units === units) return weight.value;
    const amount = number(weight.value);
    const converted = units === 'metric' ? poundsToKilograms(amount) : kilogramsToPounds(amount);
    return positive(converted) ? text(converted) : '';
  }

  function calculateCalories(state) {
    const age = number(state.age);
    const centimetres = heightInCentimetres(state.height);
    const weight = number(state.weight.value);
    const kilograms = state.weight.units === 'us' ? poundsToKilograms(weight) : weight;
    const fat = number(state.bodyFatPercent);
    const errors = {};
    if (!(age >= 15 && age <= 80)) errors.age = 'Enter an age from 15 to 80.';
    if (!sexes.includes(state.sex)) errors.sex = 'Select a sex.';
    if (!positive(centimetres)) {
      if (state.units === 'metric') errors.cm = 'Enter a height greater than 0.';
      else {
        const { feet, inches } = heightInputs(state.height, state.units);
        if (!validFeet(number(feet))) errors.feet = 'Enter whole feet, 0 or more.';
        if (!validInches(number(inches))) errors.inches = 'Enter inches from 0 to less than 12.';
        if (!errors.feet && !errors.inches) errors.inches = 'Enter a height greater than 0.';
      }
    }
    if (!positive(kilograms)) errors.weight = 'Enter a weight greater than 0.';
    if (state.formula === 'katch-mcardle' && !(fat > 0 && fat < 100)) {
      errors.bodyFatPercent = 'Enter a percentage greater than 0 and less than 100.';
    }
    if (Object.keys(errors).length) return { errors, result: null };

    const male = state.sex === 'male';
    let bmr;
    if (state.formula === 'katch-mcardle') bmr = 370 + 21.6 * kilograms * (1 - fat / 100);
    else if (state.formula === 'harris-benedict') {
      bmr = male ? 13.397 * kilograms + 4.799 * centimetres - 5.677 * age + 88.362
        : 9.247 * kilograms + 3.098 * centimetres - 4.330 * age + 447.593;
    } else bmr = 10 * kilograms + 6.25 * centimetres - 5 * age + (male ? 5 : -161);

    const calories = bmr * activities[state.activity];
    if (!Number.isFinite(calories)) return { errors, result: null };
    const bmrOnly = state.activity === 'bmr-only';
    const rows = bmrOnly ? [] : calorieOffsets.map((offset, index) => ({
      rate: `${weeklyRates[state.units][index]}/week`, loss: calories - offset, gain: calories + offset,
    }));
    return { errors, result: { calories, bmrOnly, rows } };
  }

  const api = { initialCalculatorState, validateCalculatorState, calculateCalories, heightInputs, weightInput };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CaloCalculator = api;
})(globalThis);
