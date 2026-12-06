((root) => {
  function torontoDate(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    const part = (type) => parts.find(item => item.type === type).value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  }

  function calendarDate(value) {
    if (value instanceof Date) return torontoDate(value);
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001-01-01') {
      throw new Error('Invalid calendar date.');
    }
    const parsed = new Date(`${value}T12:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
      throw new Error('Invalid calendar date.');
    }
    return value;
  }

  function shiftDate(value, days) {
    const parsed = new Date(`${calendarDate(value)}T12:00:00Z`);
    parsed.setUTCDate(parsed.getUTCDate() + days);
    return calendarDate(parsed.toISOString().slice(0, 10));
  }

  function shiftMonth(value, months) {
    const first = `${calendarDate(value).slice(0, 7)}-01`;
    const parsed = new Date(`${first}T12:00:00Z`);
    parsed.setUTCMonth(parsed.getUTCMonth() + months);
    return calendarDate(parsed.toISOString().slice(0, 10));
  }

  const api = { torontoDate, calendarDate, shiftDate, shiftMonth };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CaloDate = api;
})(globalThis);
