(() => {
  const { nutrients, validateFood } = window.CaloFood;
  const { readNumberInput, setNumberInput, formatNumberChange } = window.CaloNumber;
  const dialog = document.getElementById('quick-add-dialog');
  const form = document.getElementById('quick-add-form');
  const fields = document.getElementById('quick-add-fields');
  const status = document.getElementById('quick-add-status');
  const button = document.getElementById('quick-add-button');
  const amount = form.elements.namedItem('servingSize');
  let saving = false;
  let date;

  for (const { key, label, indented } of nutrients) {
    const row = document.createElement('label');
    row.className = `nutrition-row${indented ? ' indented' : ''}`;
    const text = document.createElement('span');
    text.textContent = label;
    const input = document.createElement('input');
    Object.assign(input, { name: key, type: 'number', min: '0', max: '1000000000', step: 'any', placeholder: '—' });
    row.append(text, input);
    document.getElementById('quick-add-nutrients').append(row);
  }

  button.addEventListener('click', () => {
    if (saving) return;
    date = getSelectedDate();
    form.reset();
    setNumberInput(amount, amount.valueAsNumber);
    for (const { key } of nutrients) setNumberInput(form.elements.namedItem(key), null);
    status.textContent = '';
    document.getElementById('quick-add-date').textContent = `Adding to ${date}`;
    dialog.showModal();
    dialog.querySelector('.quick-add-scroll').scrollTop = 0;
    form.elements.namedItem('name').focus();
  });
  document.getElementById('quick-add-cancel').addEventListener('click', () => { if (!saving) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  dialog.addEventListener('close', () => button.focus());
  form.addEventListener('change', formatNumberChange);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving) return;
    let food;
    try {
      food = validateFood({
        name: form.elements.namedItem('name').value,
        brand: form.elements.namedItem('brand').value,
        servingSize: readNumberInput(amount),
        servingUnit: form.elements.namedItem('servingUnit').value,
        nutrients: Object.fromEntries(nutrients.map(({ key }) => {
          const input = form.elements.namedItem(key);
          return [key, input.value === '' && !input.validity.badInput ? null : readNumberInput(input)];
        })),
      });
    } catch (error) { status.textContent = error.message; return; }
    saving = true;
    fields.disabled = true;
    status.textContent = 'Adding food…';
    try {
      await window.calo.quickAddFood(food, date);
      dialog.close();
      window.dispatchEvent(new Event('food-logged'));
      refresh();
    } catch {
      status.textContent = 'Could not add this food. Your entries are still here; please try again.';
    } finally {
      saving = false;
      fields.disabled = false;
    }
  });
})();
