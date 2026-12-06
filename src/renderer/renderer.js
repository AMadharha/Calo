const definitions = [
  { key: 'calories', label: 'Calories', unit: 'kcal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'carbs', label: 'Carbs', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
];
const { formatNumber, formatInputNumber } = window.CaloNumber;
const signedFormat = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const validGoal = value => Number.isFinite(value) && value > 0 && value <= 100000;
const status = document.getElementById('status');
const cards = new Map();
let dashboardRequest = 0;
let selectedDate = CaloDate.torontoDate();
let lastToday = selectedDate;

function getSelectedDate() { return selectedDate; }

function updateDateUI() {
  const date = document.getElementById('date');
  date.dateTime = selectedDate;
  date.textContent = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric',
  }).format(new Date(`${selectedDate}T12:00:00Z`));
  const isToday = selectedDate === CaloDate.torontoDate();
  document.getElementById('overview-heading').textContent = isToday ? 'Today, at a glance' : 'Day at a glance';
  document.getElementById('today-log-heading').textContent = isToday ? "Today's Log" : 'Daily Log';
  document.getElementById('today-button').textContent = isToday ? "Today's Log" : 'Daily Log';
  document.getElementById('today-log-empty').textContent = isToday ? 'No foods logged today.' : 'No foods logged on this date.';
  document.getElementById('dashboard-page').setAttribute('aria-label', `Nutrition for ${selectedDate}`);
  document.getElementById('mini-metrics').setAttribute('aria-label', `Nutrition summary for ${selectedDate}`);
  document.getElementById('previous-date').disabled = selectedDate === '0001-01-01';
  document.getElementById('next-date').disabled = selectedDate === '9999-12-31';
}

function clearDateTotals() {
  for (const state of cards.values()) {
    state.total = null;
    draw(state);
  }
}

function selectDate(date) {
  selectedDate = CaloDate.calendarDate(date);
  updateDateUI();
  clearDateTotals();
  window.dispatchEvent(new Event('selected-date-changed'));
  refresh();
}

function createMetricView(state, container, compact = false) {
  const { key, label } = state;
  const card = document.createElement('article');
  card.className = `metric ${key}${compact ? ' mini-metric' : ''}`;
  card.innerHTML = `
    <div class="ring">
      <svg viewBox="0 0 200 200" role="progressbar" aria-label="${label} consumed" aria-valuemin="0">
        <circle class="track" cx="100" cy="100" r="88" />
        <circle class="progress" cx="100" cy="100" r="88" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" />
      </svg>
      <div class="ring-center">
        <span class="consumed" aria-hidden="true">—</span>
        <button class="goal" type="button" title="Double-click to edit ${label.toLowerCase()} goal" disabled>/—</button>
        <input class="goal-input" type="text" inputmode="decimal" aria-label="${label} goal" autocomplete="off" hidden>
      </div>
    </div>
    <p class="metric-caption">${label} <span class="difference">(—)</span></p>`;
  container.append(card);
  const button = card.querySelector('.goal');
  const input = card.querySelector('.goal-input');
  let editing = false;

  function edit() {
    if (state.saving || state.goal === null) return;
    editing = true;
    input.value = formatInputNumber(state.goal);
    button.hidden = true;
    input.hidden = false;
    input.focus();
    input.select();
  }

  function closeEditor() {
    editing = false;
    input.hidden = true;
    button.hidden = false;
  }

  async function commit() {
    if (!editing) return;
    const text = input.value.trim();
    closeEditor();
    if (text === formatInputNumber(state.goal)) return;
    const value = Number(text);
    if (!validGoal(value)) {
      status.textContent = 'Goal not saved. Enter a number greater than 0 and no more than 100,000.';
      return;
    }
    if (value === state.goal) return;
    state.saving = true;
    draw(state);
    status.textContent = `Saving ${label.toLowerCase()} goal…`;
    try {
      state.goal = await window.calo.saveGoal(key, value);
      refresh();
      window.dispatchEvent(new Event('goal-saved'));
      status.textContent = `${label} goal saved.`;
    } catch {
      status.textContent = `${label} goal could not be saved. Please try again.`;
    } finally {
      state.saving = false;
      draw(state);
    }
  }

  button.addEventListener('dblclick', edit);
  button.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); edit(); }
  });
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', async (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      await commit();
      button.focus();
    }
    if (event.key === 'Escape') {
      closeEditor();
      button.focus();
    }
  });
  return {
    card, button, consumed: card.querySelector('.consumed'), delta: card.querySelector('.difference'),
    progress: card.querySelector('.progress'), ring: card.querySelector('svg'),
  };
}

function draw(state) {
  const { label, goal, total, unit } = state;
  const ready = total !== null && goal !== null;
  const goalText = formatNumber(goal);
  const totalText = formatNumber(total);
  const difference = ready ? Number(formatInputNumber(total - goal)) : null;
  const percentage = ready ? Math.min(100, total / goal * 100) : 0;
  for (const { card, button, consumed, delta, progress, ring } of state.views) {
    consumed.textContent = totalText;
    button.textContent = `/${goalText}`;
    button.disabled = state.saving || goal === null;
    button.setAttribute('aria-label', `Edit ${label.toLowerCase()} goal, ${goalText} ${unit}`);
    card.classList.toggle('long-total', totalText.length > 6);
    card.classList.toggle('long-goal', goalText.length > 6);
    delta.textContent = `(${ready ? signedFormat.format(difference) : '—'})`;
    delta.title = ready ? `${formatNumber(Math.abs(difference))} ${unit} ${difference < 0 ? 'under goal' : difference > 0 ? 'over goal' : 'from goal'}` : '';
    progress.setAttribute('stroke-dashoffset', String(100 - percentage));
    progress.setAttribute('visibility', percentage > 0 ? 'visible' : 'hidden');
    ring.setAttribute('aria-busy', String(total === null));
    if (ready) {
      ring.setAttribute('aria-valuemax', String(goal));
      ring.setAttribute('aria-valuenow', String(Math.min(total, goal)));
      ring.setAttribute('aria-valuetext', `${totalText} of ${goalText} ${unit}`);
    } else {
      for (const attribute of ['aria-valuemax', 'aria-valuenow', 'aria-valuetext']) ring.removeAttribute(attribute);
    }
  }
}

const overviewMetrics = document.getElementById('metrics');
const miniMetrics = document.getElementById('mini-metrics');
for (const definition of definitions) {
  const state = { ...definition, goal: null, total: null, saving: false };
  state.views = [createMetricView(state, overviewMetrics), createMetricView(state, miniMetrics, true)];
  cards.set(state.key, state);
  draw(state);
}

async function refresh() {
  const today = CaloDate.torontoDate();
  if (today !== lastToday) {
    const followingToday = selectedDate === lastToday;
    lastToday = today;
    if (followingToday) {
      selectedDate = today;
      clearDateTotals();
      window.dispatchEvent(new Event('selected-date-changed'));
    }
    updateDateUI();
  }
  const current = ++dashboardRequest;
  const requestedDate = selectedDate;
  try {
    const dashboard = await window.calo.getDashboard(requestedDate);
    if (current !== dashboardRequest || requestedDate !== selectedDate) return;
    for (const [key, state] of cards) {
      if (!state.saving) state.goal = dashboard.goals[key] ?? null;
      state.total = dashboard.totals[key];
      draw(state);
    }
    if (status.textContent.startsWith('Loading') || status.textContent.startsWith('Could not load')) status.textContent = '';
  } catch {
    if (current === dashboardRequest) status.textContent = 'Could not load nutrition for this date. Retrying shortly.';
  }
}

updateDateUI();
document.getElementById('previous-date').addEventListener('click', () => selectDate(CaloDate.shiftDate(selectedDate, -1)));
document.getElementById('next-date').addEventListener('click', () => selectDate(CaloDate.shiftDate(selectedDate, 1)));
document.getElementById('go-to-today').addEventListener('click', () => selectDate(CaloDate.torontoDate()));
refresh();
setInterval(refresh, 30000);
window.addEventListener('focus', refresh);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

const dashboardPage = document.getElementById('dashboard-page');
const foodDatabasePage = document.getElementById('food-database-page');
const todayButton = document.getElementById('today-button');
const overviewButton = document.getElementById('overview-button');
const foodDatabaseButton = document.getElementById('food-database-button');
const statisticsButton = document.getElementById('statistics-button');

function showPage(page) {
  // Commit any focused goal before hiding its page.
  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  const showFoodDatabase = page === 'food-database';
  const showMyFood = page === 'my-food';
  const showLog = page === 'log';
  const showStatistics = page === 'statistics';
  dashboardPage.hidden = showFoodDatabase || showMyFood || showLog || showStatistics;
  document.getElementById('mini-metrics').hidden = !dashboardPage.hidden;
  document.getElementById('settings-button').hidden = dashboardPage.hidden;
  document.getElementById('statistics-page').hidden = !showStatistics;
  document.getElementById('today-log-page').hidden = !showLog;
  foodDatabasePage.hidden = !showFoodDatabase;
  document.getElementById('my-food-page').hidden = !showMyFood;
  todayButton.removeAttribute('aria-current');
  overviewButton.removeAttribute('aria-current');
  foodDatabaseButton.removeAttribute('aria-current');
  statisticsButton.removeAttribute('aria-current');
  (showFoodDatabase || showMyFood ? foodDatabaseButton : showLog ? todayButton : showStatistics ? statisticsButton : overviewButton).setAttribute('aria-current', 'page');
  if (showFoodDatabase) document.getElementById('food-database-heading').focus();
  else if (showMyFood) document.getElementById('my-food-heading').focus();
  else if (showStatistics) {
    document.getElementById('statistics-heading').focus();
    window.dispatchEvent(new Event('statistics-opened'));
  }
  else if (showLog) {
    document.getElementById('today-log-heading').focus();
    window.dispatchEvent(new Event('today-log-opened'));
  }
  else { overviewButton.focus(); }
  refresh();
}

foodDatabaseButton.addEventListener('click', () => showPage('food-database'));
todayButton.addEventListener('click', () => showPage('log'));
overviewButton.addEventListener('click', () => showPage('today'));
statisticsButton.addEventListener('click', () => showPage('statistics'));
