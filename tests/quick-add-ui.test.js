const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const model = require('../src/food-model');
const numbers = require('../src/number-format');

test('quick add captures the date, prevents duplicate submits, and retains failed drafts', async () => {
  const inputs = new Map();
  class Element {
    constructor() { this.handlers = {}; this.value = ''; this.validity = {}; this.disabled = false; }
    addEventListener(type, handler) { this.handlers[type] = handler; }
    append(...children) { for (const child of children) if (child.name) inputs.set(child.name, child); }
    focus() {}
    showModal() { this.open = true; }
    close() { this.open = false; this.handlers.close?.(); }
    querySelector() { return {}; }
  }
  const nodes = new Map();
  const get = id => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); };
  for (const key of ['name', 'brand', 'servingSize', 'servingUnit']) inputs.set(key, new Element());
  const form = get('quick-add-form');
  form.elements = { namedItem: key => inputs.get(key) };
  form.reset = () => {
    for (const input of inputs.values()) { input.value = ''; input.valueAsNumber = NaN; }
    inputs.get('servingSize').valueAsNumber = 1;
    inputs.get('servingUnit').value = 'serving';
  };
  let date = '2026-12-02', calls = 0, sent, resolve, reject, refreshed = 0;
  const events = [];
  const context = { document: { getElementById: get, createElement: () => new Element() },
    window: { CaloFood: model, CaloNumber: numbers, dispatchEvent: event => events.push(event.type), calo: {
      quickAddFood: (food, selectedDate) => {
        calls++; sent = { food, date: selectedDate };
        return new Promise((res, rej) => { resolve = res; reject = rej; });
      },
    } }, Event, getSelectedDate: () => date, refresh: () => { refreshed++; } };
  vm.runInNewContext(readFileSync(path.join(__dirname, '../src/renderer/quick-add.js'), 'utf8'), context);
  get('quick-add-button').handlers.click();
  inputs.get('name').value = 'One-off dinner';
  const calories = inputs.get('calories');
  calories.validity.valid = true;
  calories.value = '550.12345';
  calories.valueAsNumber = 550.12345;
  calories.handlers.input();
  form.handlers.change({ target: calories });
  assert.equal(calories.value, '550.12');
  date = '2026-12-03';
  const submit = () => form.handlers.submit({ preventDefault() {} });
  const pending = submit();
  await submit();
  assert.equal(calls, 1);
  assert.equal(sent.date, '2026-12-02');
  assert.equal(sent.food.nutrients.calories, 550.12345);
  assert.equal(sent.food.nutrients.protein, null);
  assert.equal(get('quick-add-fields').disabled, true);
  let cancelled = false;
  get('quick-add-dialog').handlers.cancel({ preventDefault() { cancelled = true; } });
  assert.equal(cancelled, true);
  reject(new Error('Failed write')); await pending;
  assert.equal(get('quick-add-dialog').open, true);
  assert.equal(inputs.get('name').value, 'One-off dinner');
  assert.equal(get('quick-add-fields').disabled, false);
  assert.match(get('quick-add-status').textContent, /try again/);
  const retry = submit(); resolve(); await retry;
  assert.equal(get('quick-add-dialog').open, false);
  assert.deepEqual(events, ['food-logged']);
  assert.equal(refreshed, 1);
});
