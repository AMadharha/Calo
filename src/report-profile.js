function normalizeAge(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const age = Number(value);
  return Number.isInteger(age) && age >= 1 && age <= 120 ? age : null;
}
module.exports = { normalizeAge };
