(() => {
  const button = document.getElementById('settings-button');
  const dialog = document.getElementById('settings-dialog');
  const form = document.getElementById('settings-form');
  const fields = document.getElementById('settings-fields');
  const save = document.getElementById('settings-save');
  const cancel = document.getElementById('settings-cancel');
  const status = document.getElementById('settings-status');
  const weight = document.getElementById('settings-weight-value');
  const weightDate = document.getElementById('settings-weight-date');
  const goalFields = [...form.querySelectorAll('[data-goal]')];
  const { formatNumber, readNumberInput, setNumberInput, formatNumberChange } = window.CaloNumber;
  const feet = form.elements.namedItem('heightFeet');
  const inches = form.elements.namedItem('heightInches');
  let savedGoals;
  let request = 0;
  let saving = false;
  let loaded = false;

  button.addEventListener('click', async () => {
    const current = ++request;
    loaded = false;
    form.reset();
    fields.disabled = true;
    save.disabled = true;
    weight.textContent = '—';
    weightDate.textContent = 'Loading…';
    status.textContent = 'Loading settings…';
    dialog.showModal();
    try {
      const [data, dashboard] = await Promise.all([window.calo.getSettings(), window.calo.getDashboard(getSelectedDate())]);
      if (current !== request || !dialog.open) return;
      savedGoals = dashboard.goals;
      for (const input of goalFields) setNumberInput(input, savedGoals[input.dataset.goal]);
      for (const key of ['sex', 'age', 'activityLevel']) form.elements.namedItem(key).value = data[key] ?? '';
      feet.value = data.heightFeet ?? '';
      setNumberInput(inches, data.heightInches);
      weight.textContent = data.latestWeight ? `${formatNumber(data.latestWeight.pounds)} lb` : '—';
      weightDate.textContent = data.latestWeight ? `Recorded ${data.latestWeight.date}` : 'No weight recorded yet';
      loaded = true;
      fields.disabled = false;
      save.disabled = false;
      status.textContent = '';
      goalFields[0].focus({ preventScroll: true });
      dialog.scrollTop = 0;
    } catch {
      if (current !== request || !dialog.open) return;
      weightDate.textContent = 'Weight unavailable';
      status.textContent = 'Could not load settings. Close and reopen to retry.';
    }
  });
  cancel.addEventListener('click', () => { if (!saving) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  dialog.addEventListener('close', () => { ++request; button.focus(); });
  form.addEventListener('change', formatNumberChange);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving || !loaded) return;
    const goalValues = goalFields.map(input => [input.dataset.goal, readNumberInput(input)]);
    if (goalValues.some(([, value]) => !validGoal(value))) {
      status.textContent = 'Enter goals greater than 0 and no more than 100,000.';
      return;
    }
    const goals = Object.fromEntries(goalValues.filter(([key, value]) => value !== savedGoals[key]));
    const heightFeet = feet.valueAsNumber;
    const heightInches = readNumberInput(inches);
    const blank = feet.value === '' && inches.value === '';
    if (!blank && (!Number.isInteger(heightFeet) || heightFeet < 0 || heightFeet > 9
        || !Number.isFinite(heightInches) || heightInches < 0 || heightInches >= 12
        || heightFeet * 12 + heightInches <= 0)) {
      status.textContent = 'Enter both feet and inches (use 0 if needed), or leave both blank.';
      return;
    }
    saving = true;
    fields.disabled = true;
    save.disabled = true;
    cancel.disabled = true;
    status.textContent = 'Saving…';
    try {
      await window.calo.saveSettings({
        age: form.elements.namedItem('age').value === '' ? null : form.elements.namedItem('age').valueAsNumber,
        sex: form.elements.namedItem('sex').value,
        activityLevel: form.elements.namedItem('activityLevel').value,
        heightFeet: blank ? null : heightFeet, heightInches: blank ? null : heightInches,
        goals });
      if (Object.keys(goals).length) {
        refresh();
        window.dispatchEvent(new Event('goal-saved'));
      }
      dialog.close();
    } catch {
      status.textContent = 'Could not save settings. Your entries are still here; please try again.';
    } finally {
      saving = false;
      fields.disabled = false;
      save.disabled = false;
      cancel.disabled = false;
    }
  });
})();
