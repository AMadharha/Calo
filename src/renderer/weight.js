(() => {
  const { readNumberInput, setNumberInput } = window.CaloNumber;
  const form = document.getElementById('daily-weight-form');
  const input = document.getElementById('daily-weight');
  const status = document.getElementById('weight-status');
  let request = 0;
  let saving = false;
  let dirty = false;
  let inputDate = null;
  let savedValue = null;

  async function loadWeight() {
    if (saving || dirty) return;
    const current = ++request;
    const date = getSelectedDate();
    input.disabled = true;
    try {
      const result = await window.calo.getWeight(date);
      if (current !== request || date !== getSelectedDate()) return;
      setNumberInput(input, result.pounds);
      inputDate = date;
      savedValue = result.pounds;
      status.textContent = '';
      input.disabled = false;
    } catch {
      if (current === request) status.textContent = 'Could not load weight. Reopen the log to retry.';
    }
  }

  input.addEventListener('input', () => { dirty = true; status.textContent = ''; });
  async function saveWeight() {
    if (saving || input.disabled || !dirty || inputDate === null) return;
    const pounds = readNumberInput(input);
    if (!input.checkValidity() || pounds <= 0) {
      status.textContent = 'Weight not saved. Enter a number greater than 0 and no more than 10,000 lb.';
      return;
    }
    const date = inputDate;
    if (pounds === savedValue) {
      setNumberInput(input, pounds);
      dirty = false;
      return;
    }
    saving = true;
    ++request;
    input.disabled = true;
    status.textContent = 'Saving weight…';
    try {
      await window.calo.saveWeight(date, pounds);
      if (date === getSelectedDate()) {
        setNumberInput(input, pounds);
        savedValue = pounds;
        dirty = false;
        status.textContent = 'Weight saved.';
      }
      window.dispatchEvent(new Event('weight-saved'));
    } catch {
      if (date === getSelectedDate()) status.textContent = 'Could not save weight. Please try again.';
    } finally {
      saving = false;
      if (date !== getSelectedDate()) loadWeight();
      else { input.disabled = false; }
    }
  }
  input.addEventListener('blur', saveWeight);
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); saveWeight(); }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    saveWeight();
  });
  window.addEventListener('today-log-opened', loadWeight);
  window.addEventListener('selected-date-changed', () => {
    // A programmatic date change may happen before blur. Save against the field's original date.
    saveWeight();
    ++request;
    dirty = false;
    input.value = '';
    status.textContent = '';
    input.disabled = true;
    if (!document.getElementById('today-log-page').hidden) loadWeight();
  });
})();
