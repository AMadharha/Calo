(() => {
  const { nutrients, validateFood, normalizeFood, scaleFood } = window.CaloFood;
  const { formatNumber, readNumberInput, setNumberInput, formatNumberChange } = window.CaloNumber;
  const search = document.getElementById('food-search');
  const list = document.getElementById('food-list');
  const listStatus = document.getElementById('food-list-status');
  const detail = document.getElementById('food-detail');
  const placeholder = document.getElementById('food-placeholder');
  const form = document.getElementById('food-form');
  const fields = document.getElementById('food-fields');
  const message = document.getElementById('food-message');
  const newButton = document.getElementById('new-food-button');
  const normalizeButton = document.getElementById('normalize-food');
  const deleteDialog = document.getElementById('delete-food-dialog');
  let editingId = null;
  let pendingDeleteId = null;
  let foods = [];
  let selectedFood = null;
  let selectionRequest = 0;
  let saving = false;
  let source = 'my-food';
  let listRequest = 0;

  for (const { key, label, indented } of nutrients) {
    const row = document.createElement('label');
    row.className = `nutrition-row${indented ? ' indented' : ''}`;
    const text = document.createElement('span');
    text.textContent = `${label}:`;
    const input = document.createElement('input');
    input.name = key;
    input.type = 'number';
    input.min = '0';
    input.max = '1000000000';
    input.step = 'any';
    input.placeholder = '—';
    row.append(text, input);
    document.getElementById('nutrition-inputs').append(row);
  }

  function renderList() {
    const query = search.value.trim().toLocaleLowerCase();
    const matches = foods.filter(food => `${food.brand} ${food.name}`.toLocaleLowerCase().includes(query));
    list.replaceChildren();
    for (const food of matches) {
      const option = document.createElement('option');
      option.value = String(food.id);
      option.textContent = food.brand ? `${food.name} — ${food.brand}` : food.name;
      list.append(option);
    }
    list.value = selectedFood ? String(selectedFood.id) : '';
    listStatus.textContent = matches.length ? `${matches.length} food${matches.length === 1 ? '' : 's'}`
      : foods.length ? 'No matching foods.' : 'No foods yet.';
  }

  async function loadList() {
    const request = ++listRequest;
    listStatus.textContent = 'Loading…';
    try {
      const result = await window.calo.listFoods(source);
      if (request !== listRequest) return;
      foods = result;
      renderList();
    } catch {
      if (request === listRequest) listStatus.textContent = 'Could not load foods. Reopen this food source to retry.';
    }
  }

  function showDetail(food) {
    detail.replaceChildren();
    const brand = document.createElement('p');
    brand.className = 'food-brand';
    brand.textContent = food.brand || 'No brand';
    const name = document.createElement('h3');
    name.textContent = food.name;
    const heading = document.createElement('div');
    heading.className = 'food-title-row';
    const actions = document.createElement('div');
    actions.className = 'food-item-actions';
    const amountLabel = document.createElement('div');
    amountLabel.className = 'food-amount';
    const amount = document.createElement('input');
    amount.id = 'food-amount';
    amount.type = 'number';
    amount.min = '0';
    amount.max = '1000000';
    amount.step = 'any';
    setNumberInput(amount, food.servingSize);
    amount.setAttribute('aria-label', `Amount eaten (${food.servingUnit})`);
    const unit = document.createElement('span');
    unit.textContent = food.servingUnit;
    const amountBox = document.createElement('div');
    amountBox.className = 'amount-box';
    const doubleAmount = document.createElement('button');
    doubleAmount.id = 'double-amount';
    doubleAmount.className = 'double-amount';
    doubleAmount.type = 'button';
    doubleAmount.textContent = '×2';
    doubleAmount.title = 'Double amount';
    doubleAmount.setAttribute('aria-label', 'Double amount');
    doubleAmount.addEventListener('click', () => {
      if (saving || amount.disabled) return;
      try {
        const doubled = readNumberInput(amount) * 2;
        scaleFood(food, doubled);
        setNumberInput(amount, doubled);
        previewPortion();
      } catch (error) {
        message.textContent = error.message;
      }
    });
    amountBox.append(amount, doubleAmount);
    amountLabel.append(amountBox, unit);
    const log = iconButton('Log food', '<path d="M8 4H5v17h14V4h-3M9 3h6v4H9zM8 14l3 3 5-6" />');
    log.id = 'log-food';
    const edit = iconButton('Edit', '<path d="m14 5 5 5M4 20l5-1L20 8a2.1 2.1 0 0 0-5-5L4 14Z" />');
    edit.id = 'edit-food';
    edit.addEventListener('click', () => { if (!saving) openForm(food); });
    const remove = iconButton('Delete', '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" />');
    remove.id = 'delete-food';
    remove.addEventListener('click', () => {
      if (saving) return;
      pendingDeleteId = food.id;
      deleteDialog.returnValue = 'cancel';
      document.getElementById('delete-food-description').textContent = `Delete “${food.name}”? This cannot be undone.`;
      deleteDialog.showModal();
    });
    actions.append(amountLabel, log);
    if (!food.source) actions.append(edit, remove);
    if (food.servingSize === 0) {
      amount.disabled = true;
      doubleAmount.disabled = true;
      log.disabled = true;
      log.title = 'Source serving weight is 0 g; gram-based logging is unavailable';
    }
    heading.append(name, actions);
    const serving = document.createElement('p');
    serving.className = 'food-serving';
    serving.textContent = `Serving size: ${formatNumber(food.servingSize)} ${food.servingUnit}`;
    const nutrition = document.createElement('dl');
    nutrition.className = 'nutrition-values';
    const values = new Map();
    for (const { key, label, indented } of nutrients) {
      const row = document.createElement('div');
      row.className = `nutrition-row${indented ? ' indented' : ''}`;
      const term = document.createElement('dt');
      term.textContent = `${label}:`;
      const value = document.createElement('dd');
      value.textContent = formatNumber(food.nutrients[key]);
      values.set(key, value);
      row.append(term, value);
      nutrition.append(row);
    }
    detail.append(brand, heading, serving);
    if (food.metadata?.servingNotes || food.metadata?.sourceNotes || food.servingSize === 0) {
      const notes = document.createElement('p');
      notes.className = 'serving-notes';
      notes.textContent = [food.metadata?.servingNotes, food.metadata?.sourceNotes,
        food.servingSize === 0 ? 'Gram-based logging is unavailable for this item.' : ''].filter(Boolean).join(' ');
      detail.append(notes);
    }
    detail.append(nutrition);
    detail.hidden = false;
    detail.scrollTop = 0;
    form.hidden = true;
    placeholder.hidden = true;
    editingId = null;
    function previewPortion() {
      try {
        const portion = scaleFood(food, readNumberInput(amount));
        for (const { key } of nutrients) values.get(key).textContent = formatNumber(portion.nutrients[key]);
        serving.textContent = `Nutrition for: ${formatNumber(portion.servingSize)} ${portion.servingUnit}`;
        amount.removeAttribute('aria-invalid');
        log.disabled = false;
      } catch {
        for (const value of values.values()) value.textContent = '—';
        serving.textContent = 'Enter a valid amount to preview nutrition.';
        amount.setAttribute('aria-invalid', 'true');
        log.disabled = true;
      }
    }
    amount.addEventListener('input', previewPortion);
    amount.addEventListener('change', formatNumberChange);
    log.addEventListener('click', async () => {
      if (saving || log.disabled) return;
      const eaten = readNumberInput(amount);
      try { scaleFood(food, eaten); }
      catch (error) { message.textContent = error.message; return; }
      saving = true;
      ++selectionRequest;
      newButton.disabled = true;
      list.disabled = true;
      amount.disabled = true;
      actions.querySelectorAll('button').forEach(button => { button.disabled = true; });
      message.textContent = 'Logging food…';
      const logDate = getSelectedDate();
      try {
        await window.calo.logFood(food.id, eaten, logDate);
        showDetail(food);
        message.textContent = `Logged ${formatNumber(eaten)} ${food.servingUnit} of ${food.name} for ${logDate}.`;
        refresh();
        window.dispatchEvent(new Event('food-logged'));
      } catch {
        message.textContent = 'Could not log this food. Please try again.';
      } finally {
        saving = false;
        newButton.disabled = false;
        list.disabled = false;
        amount.disabled = false;
        actions.querySelectorAll('button').forEach(button => { button.disabled = false; });
      }
    });
  }

  function iconButton(label, svgContent) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'food-icon-button';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${svgContent}</svg>`;
    return button;
  }

  function openForm(food = null) {
    if (source !== 'my-food' || food?.source) return;
    ++selectionRequest;
    editingId = food?.id ?? null;
    form.reset();
    document.getElementById('food-form-heading').textContent = food ? 'Edit Food' : 'New Food';
    if (food) {
      for (const key of ['brand', 'name', 'servingUnit']) form.elements.namedItem(key).value = food[key];
    }
    setNumberInput(form.elements.namedItem('servingSize'), food?.servingSize);
    for (const { key } of nutrients) setNumberInput(form.elements.namedItem(key), food?.nutrients[key]);
    normalizeButton.textContent = `Normalize to 100 ${food?.servingUnit ?? 'g'}`;
    detail.hidden = true;
    placeholder.hidden = true;
    form.hidden = false;
    list.value = food ? String(food.id) : '';
    message.textContent = '';
    form.querySelector('.food-form-scroll').scrollTop = 0;
    form.elements.namedItem('brand').focus();
  }

  deleteDialog.addEventListener('close', async () => {
    const id = pendingDeleteId;
    pendingDeleteId = null;
    if (deleteDialog.returnValue !== 'delete' || id === null || saving) return;
    saving = true;
    ++selectionRequest;
    newButton.disabled = true;
    list.disabled = true;
    detail.querySelectorAll('button').forEach(button => { button.disabled = true; });
    message.textContent = 'Deleting food…';
    try {
      await window.calo.deleteFood(id);
      foods = foods.filter(food => food.id !== id);
      selectedFood = null;
      editingId = null;
      detail.replaceChildren();
      detail.hidden = true;
      form.hidden = true;
      placeholder.hidden = false;
      renderList();
      message.textContent = 'Food deleted.';
    } catch {
      message.textContent = 'Could not delete this food. Please try again.';
    } finally {
      saving = false;
      newButton.disabled = false;
      list.disabled = false;
      detail.querySelectorAll('button').forEach(button => { button.disabled = false; });
      list.focus();
    }
  });

  function readForm() {
    const number = (name) => readNumberInput(form.elements.namedItem(name));
    return {
      brand: form.elements.namedItem('brand').value,
      name: form.elements.namedItem('name').value,
      servingSize: number('servingSize'),
      servingUnit: form.elements.namedItem('servingUnit').value,
      nutrients: Object.fromEntries(nutrients.map(({ key }) => [key,
        form.elements.namedItem(key).value === '' && !form.elements.namedItem(key).validity.badInput
          ? null : number(key)])),
    };
  }

  function openSource(nextSource) {
    if (saving) return;
    if (source !== nextSource) {
      ++selectionRequest;
      source = nextSource;
      foods = [];
      selectedFood = null;
      editingId = null;
      search.value = '';
      form.hidden = true;
      detail.hidden = true;
      detail.replaceChildren();
      placeholder.hidden = false;
      message.textContent = '';
      renderList();
    }
    document.getElementById('my-food-heading').textContent = ({
      'my-food': 'My Food', subway: 'Subway', wendys: "Wendy's", mcdonalds: "McDonald's", tacobell: 'Taco Bell',
      'pizza-pizza': 'Pizza Pizza', popeyes: 'Popeyes', kfc: 'KFC', 'dairy-queen': 'Dairy Queen', 'little-caesars': 'Little Caesars',
      dominos: "Domino's",
    })[source];
    newButton.hidden = source !== 'my-food';
    placeholder.textContent = source === 'my-food'
      ? 'Select a food to view its nutrition, or create a new food.' : 'Select a food to view its nutrition.';
    showPage('my-food');
    loadList();
  }
  document.getElementById('my-food-button').addEventListener('click', () => openSource('my-food'));
  document.getElementById('subway-button').addEventListener('click', () => openSource('subway'));
  document.getElementById('wendys-button').addEventListener('click', () => openSource('wendys'));
  document.getElementById('mcdonalds-button').addEventListener('click', () => openSource('mcdonalds'));
  document.getElementById('tacobell-button').addEventListener('click', () => openSource('tacobell'));
  document.getElementById('pizza-pizza-button').addEventListener('click', () => openSource('pizza-pizza'));
  document.getElementById('popeyes-button').addEventListener('click', () => openSource('popeyes'));
  document.getElementById('kfc-button').addEventListener('click', () => openSource('kfc'));
  document.getElementById('dairy-queen-button').addEventListener('click', () => openSource('dairy-queen'));
  document.getElementById('little-caesars-button').addEventListener('click', () => openSource('little-caesars'));
  document.getElementById('dominos-button').addEventListener('click', () => openSource('dominos'));
  document.getElementById('back-to-food-sources').addEventListener('click', () => showPage('food-database'));
  search.addEventListener('input', renderList);
  list.addEventListener('change', async () => {
    if (!list.value || saving) return;
    const request = ++selectionRequest;
    message.textContent = 'Loading food…';
    try {
      const food = await window.calo.getFood(source === 'my-food' ? Number(list.value) : list.value);
      if (request !== selectionRequest) return;
      selectedFood = food;
      showDetail(food);
      message.textContent = '';
    } catch {
      if (request === selectionRequest) message.textContent = 'Could not load this food. Select it again to retry.';
    }
  });

  newButton.addEventListener('click', () => {
    if (!saving) openForm();
  });
  document.getElementById('cancel-food').addEventListener('click', () => {
    form.hidden = true;
    editingId = null;
    message.textContent = '';
    if (selectedFood) showDetail(selectedFood);
    else placeholder.hidden = false;
    renderList();
    newButton.focus();
  });
  form.addEventListener('change', formatNumberChange);
  form.elements.namedItem('servingUnit').addEventListener('change', () => {
    normalizeButton.textContent = `Normalize to 100 ${form.elements.namedItem('servingUnit').value}`;
  });
  normalizeButton.addEventListener('click', () => {
    try {
      const draft = readForm();
      // A serving can be normalized before the user enters a food name.
      const normalized = normalizeFood({ ...draft, name: draft.name.trim() || 'Draft' });
      setNumberInput(form.elements.namedItem('servingSize'), normalized.servingSize);
      for (const { key } of nutrients) setNumberInput(form.elements.namedItem(key), normalized.nutrients[key]);
      message.textContent = `Nutrition converted to 100 ${normalized.servingUnit}. Click Save Food to keep it.`;
    } catch (error) {
      message.textContent = error.message;
    }
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving || source !== 'my-food') return;
    let input;
    try { input = validateFood(readForm()); }
    catch (error) { message.textContent = error.message; return; }
    saving = true;
    fields.disabled = true;
    newButton.disabled = true;
    list.disabled = true;
    message.textContent = 'Saving food…';
    try {
      const food = editingId === null
        ? await window.calo.createFood(input)
        : await window.calo.updateFood(editingId, input);
      selectedFood = food;
      foods = foods.filter(entry => entry.id !== food.id);
      foods.push({ id: food.id, name: food.name, brand: food.brand });
      foods.sort((a, b) => a.name.localeCompare(b.name) || a.brand.localeCompare(b.brand));
      search.value = '';
      renderList();
      showDetail(food);
      message.textContent = 'Food saved.';
    } catch {
      message.textContent = 'Could not save this food. Your entries are still here; please try again.';
    } finally {
      saving = false;
      fields.disabled = false;
      newButton.disabled = false;
      list.disabled = false;
      if (form.hidden) list.focus();
    }
  });
})();
