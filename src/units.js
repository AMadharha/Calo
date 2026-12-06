((root) => {
  const poundsToKilograms = pounds => pounds * 0.45359237;
  const kilogramsToPounds = kilograms => kilograms / 0.45359237;
  const inchesToCentimetres = inches => inches * 2.54;
  const centimetresToInches = centimetres => centimetres / 2.54;

  const api = { poundsToKilograms, kilogramsToPounds, inchesToCentimetres, centimetresToInches };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CaloUnits = api;
})(globalThis);
