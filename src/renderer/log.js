(() => {
  const page = document.getElementById('today-log-page');
  const entries = document.getElementById('today-log-entries');
  const status = document.getElementById('today-log-status');
  const { formatNumber } = window.CaloNumber;
  let request = 0;
  let deleting = false;

  async function refreshLog() {
    if (deleting) return;
    const current = ++request;
    const requestedDate = getSelectedDate();
    status.textContent = 'Loading…';
    try {
      const data = await window.calo.getLog(requestedDate);
      if (current !== request || requestedDate !== getSelectedDate()) return;
      entries.replaceChildren();
      for (const entry of data.entries) {
        const row = document.createElement('tr');
        const name = document.createElement('td');
        name.textContent = entry.name;
        if (entry.brand) {
          const brand = document.createElement('small');
          brand.textContent = entry.brand;
          name.append(brand);
        }
        row.append(name);
        const values = [`${formatNumber(entry.amount)} ${entry.unit}`,
          ...['calories', 'protein', 'carbohydrates', 'totalFat'].map(key => formatNumber(entry.nutrients[key]))];
        for (const value of values) {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.append(cell);
        }
        const actions = document.createElement('td');
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'food-icon-button log-delete';
        remove.title = 'Delete log entry';
        remove.setAttribute('aria-label', `Delete ${entry.name} from the log for ${entry.date}`);
        remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" /></svg>';
        remove.addEventListener('click', async () => {
          if (deleting) return;
          deleting = true;
          ++request;
          entries.querySelectorAll('button').forEach(button => { button.disabled = true; });
          status.textContent = 'Deleting entry…';
          try {
            await window.calo.deleteLogEntry(entry.id);
          } catch {
            deleting = false;
            entries.querySelectorAll('button').forEach(button => { button.disabled = false; });
            status.textContent = 'Could not delete this entry. Please try again.';
            if (requestedDate !== getSelectedDate()) refreshLog();
            return;
          }
          deleting = false;
          window.dispatchEvent(new Event('food-log-changed'));
          await Promise.all([refreshLog(), refresh()]);
          if (!page.hidden) (entries.querySelector('button') ?? document.getElementById('today-log-heading')).focus();
        });
        actions.append(remove);
        row.append(actions);
        entries.append(row);
      }
      document.getElementById('today-log-empty').hidden = data.entries.length !== 0;
      status.textContent = '';
    } catch {
      if (current === request) status.textContent = 'Could not load this date’s log. Reopen it to retry.';
    }
  }
  window.addEventListener('today-log-opened', refreshLog);
  window.addEventListener('selected-date-changed', () => {
    ++request;
    entries.replaceChildren();
    document.getElementById('today-log-empty').hidden = true;
    if (!page.hidden) refreshLog();
  });
  window.addEventListener('food-logged', () => { if (!page.hidden) refreshLog(); });
  window.addEventListener('focus', () => { if (!page.hidden) refreshLog(); });
  setInterval(() => { if (!page.hidden) refreshLog(); }, 30000);
})();
