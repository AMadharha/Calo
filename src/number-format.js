((root) => {
  const number = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 2 });
  const inputNumber = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 2, useGrouping: false });
  const inputValues = new WeakMap();

  function formatNumber(value) {
    if (value == null) return '—';
    const text = number.format(value);
    return value > 0 && text === '0' ? '<0.01' : text;
  }

  function formatInputNumber(value) {
    return value == null ? '' : inputNumber.format(value);
  }

  function setNumberInput(input, value) {
    if (!inputValues.has(input)) input.addEventListener('input', () => inputValues.set(input, null));
    input.value = formatInputNumber(value);
    // Keep the original precision until the field is edited.
    inputValues.set(input, { value, text: input.value });
  }

  function readNumberInput(input) {
    if (input.validity.badInput) return NaN;
    const original = inputValues.get(input);
    return original?.text === input.value ? original.value ?? NaN : input.valueAsNumber;
  }

  function formatNumberChange({ target }) {
    if (target.type === 'number' && target.validity.valid && target.value !== '') {
      setNumberInput(target, readNumberInput(target));
    }
  }

  const api = { formatNumber, formatInputNumber, setNumberInput, readNumberInput, formatNumberChange };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CaloNumber = api;
})(globalThis);
