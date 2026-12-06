const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const numbers = require('../src/number-format');

test('past log entries display rounded amounts and nutrients without changing the snapshot', async () => {
  class Element {
    children = [];
    append(child) { this.children.push(child); }
    replaceChildren() { this.children = []; }
    setAttribute() {}
    addEventListener() {}
  }

  const date = '2025-01-15';
  const entry = {
    date, name: 'Saved food', amount: 34.98765, unit: 'g',
    nutrients: { calories: 135.123456, protein: 1.005, carbohydrates: null, totalFat: 0.004 },
  };
  const snapshot = structuredClone(entry);
  const nodes = new Map();
  const handlers = {};
  const document = {
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, new Element());
      return nodes.get(id);
    },
    createElement: () => new Element(),
  };

  vm.runInNewContext(readFileSync(path.join(__dirname, '../src/renderer/log.js'), 'utf8'), {
    document, setInterval() {}, getSelectedDate: () => date,
    window: {
      CaloNumber: numbers,
      addEventListener: (type, handler) => { handlers[type] = handler; },
      calo: { getLog: async requestedDate => {
        assert.equal(requestedDate, date);
        return { entries: [entry] };
      } },
    },
  });
  await handlers['today-log-opened']();
  const [row] = nodes.get('today-log-entries').children;
  assert.deepEqual(row.children.slice(0, 6).map(cell => cell.textContent),
    ['Saved food', '34.99 g', '135.12', '1.01', '—', '<0.01']);
  assert.deepEqual(entry, snapshot);
});
