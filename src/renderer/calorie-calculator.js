(() => {
  const { calculateCalories, heightInputs, weightInput } = window.CaloCalculator;
  const { formatNumber, formatInputNumber } = window.CaloNumber;
  const get = id => document.getElementById(`calculator-${id}`);
  const form = get('form');
  const status = get('status');
  const fields = Object.fromEntries([...form.querySelectorAll('[name]')].map(input => [input.name, input]));
  const heightFields = ['cm', 'feet', 'inches'];
  const feedbackFields = ['age', 'sex', ...heightFields, 'weight', 'bodyFatPercent'];
  const touched = new Set();
  let state;
  let revision;
  let savedRevision;
  let loading = false;

  function displayConversion(value, key) {
    if (value === '') return '';
    const displayed = formatInputNumber(Number(value));
    // Keep the display valid when rounding would turn a positive amount into 0 or 12 inches.
    return (displayed === '0' && Number(value) > 0) || (key === 'inches' && displayed === '12') ? value : displayed;
  }

  function renderMeasurements() {
    const metric = state.units === 'metric';
    get('metric-height').hidden = !metric;
    get('us-height').hidden = metric;
    get('weight-label').textContent = metric ? 'Weight (kg)' : 'Weight (lb)';
    const height = heightInputs(state.height, state.units);
    for (const key of metric ? ['cm'] : ['feet', 'inches']) {
      fields[key].value = height.units === state.height.units ? height[key] : displayConversion(height[key], key);
    }
    const weight = weightInput(state.weight, state.units);
    fields.weight.value = state.weight.units === state.units ? weight : displayConversion(weight);
  }

  function renderEstimates() {
    const { errors, result } = calculateCalories(state);
    const needsBodyFat = state.formula === 'katch-mcardle';
    get('body-fat').hidden = !needsBodyFat;
    for (const key of feedbackFields) {
      const error = errors[key] && (fields[key].value.trim() || touched.has(key) || key === 'bodyFatPercent') ? errors[key] : '';
      get(`error-${key}`).textContent = error;
      if (error) fields[key].setAttribute('aria-invalid', 'true');
      else fields[key].removeAttribute('aria-invalid');
    }
    get('prompt').hidden = Boolean(result);
    get('estimates').hidden = !result;
    if (!result) {
      get('calories').textContent = '';
      get('change-rows').replaceChildren();
      get('prompt').textContent = Object.keys(errors).length ? 'Enter valid details to see an estimate.' : 'These inputs are too large to calculate an estimate.';
      return;
    }
    get('calories-label').textContent = result.bmrOnly ? 'Resting calories (BMR)' : 'Estimated daily maintenance';
    get('calories').textContent = formatNumber(Math.round(result.calories));
    get('changes').hidden = result.bmrOnly;
    const rows = result.rows.map(({ rate, loss, gain }) => {
      const row = document.createElement('tr');
      const heading = document.createElement('th');
      heading.scope = 'row';
      heading.textContent = rate;
      row.append(heading);
      for (const value of [loss, gain]) {
        const cell = document.createElement('td');
        cell.textContent = formatNumber(Math.round(value));
        row.append(cell);
      }
      return row;
    });
    get('change-rows').replaceChildren(...rows);
  }

  async function load() {
    if (state || loading) return;
    loading = true;
    status.textContent = 'Loading calculator…';
    try {
      ({ state, revision } = await window.calo.getCalorieCalculator());
      savedRevision = revision;
      for (const key of ['units', 'age', 'sex', 'activity', 'formula', 'bodyFatPercent']) fields[key].value = state[key];
      renderMeasurements();
      renderEstimates();
      get('fields').disabled = false;
      status.textContent = '';
    } catch {
      state = undefined;
      status.textContent = 'Could not load the calculator. Reopen Statistics to try again.';
    } finally {
      loading = false;
    }
  }

  function acknowledge(storedRevision) {
    if (!Number.isSafeInteger(storedRevision)) throw new Error('Calculator save failed.');
    savedRevision = Math.max(savedRevision, storedRevision);
    if (savedRevision >= revision) status.textContent = '';
  }

  async function save(draft) {
    try { acknowledge(await window.calo.saveCalorieCalculator(draft)); }
    catch {
      if (draft.revision === revision && savedRevision < revision) status.textContent = 'Could not save your calculator edits.';
    }
  }

  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', ({ target }) => {
    const { name, value } = target;
    if (!state || fields[name] !== target) return;
    touched.add(name);
    if (name === 'weight') state = { ...state, weight: { units: state.units, value } };
    else if (heightFields.includes(name)) {
      if ((name === 'cm') !== (state.units === 'metric')) return;
      state = { ...state, height: { ...heightInputs(state.height, state.units), [name]: value } };
    } else state = { ...state, [name]: value };
    if (name === 'units') renderMeasurements();
    renderEstimates();
    save({ state, revision: ++revision });
  });

  window.addEventListener('statistics-opened', load);
  window.addEventListener('beforeunload', event => {
    if (!state || savedRevision >= revision) return;
    try { acknowledge(window.calo.flushCalorieCalculator({ state, revision })); }
    catch {
      status.textContent = 'Could not save your calculator edits. Try closing Calo again.';
      event.returnValue = false;
    }
  });
})();
