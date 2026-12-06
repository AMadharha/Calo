(() => {
  const page = document.getElementById('statistics-page');
  const chart = document.getElementById('monthly-chart');
  const label = document.getElementById('chart-month');
  const status = document.getElementById('monthly-status');
  const previous = document.getElementById('previous-month');
  const next = document.getElementById('next-month');
  const weightRange = document.getElementById('monthly-weight-range');
  const averageWeight = document.getElementById('monthly-average-weight');
  const weightCount = document.getElementById('monthly-weight-count');
  const { formatNumber } = window.CaloNumber;
  const monthFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  let month = `${getSelectedDate().slice(0, 7)}-01`;
  let request = 0;

  function node(tag, attributes, text) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function updateMonth() {
    label.textContent = monthFormat.format(new Date(`${month}T12:00:00Z`));
    previous.disabled = month === '0001-01-01';
    next.disabled = month === '9999-12-01';
  }

  function render(data) {
    chart.replaceChildren();
    const left = 58, right = 488, top = 30, bottom = 222;
    const weights = data.days.filter(day => day.weight !== null);
    weightRange.textContent = weights.length
      ? `${formatNumber(weights[0].weight)} → ${formatNumber(weights.at(-1).weight)}` : '— → —';
    weightRange.title = weights.length ? `${weights[0].date} → ${weights.at(-1).date}` : '';
    averageWeight.textContent = weights.length
      ? formatNumber(weights.reduce((sum, day) => sum + day.weight, 0) / weights.length) : '—';
    weightCount.textContent = weights.length
      ? `Across ${weights.length} recorded day${weights.length === 1 ? '' : 's'}` : 'No recorded weights';
    const minimumWeight = weights.length ? Math.min(...weights.map(day => day.weight)) : 0;
    const maximumWeight = weights.length ? Math.max(...weights.map(day => day.weight)) : 200;
    const padding = Math.max(2, (maximumWeight - minimumWeight) * 0.15);
    const low = weights.length ? Math.max(0, Math.floor(minimumWeight - padding)) : 0;
    const high = weights.length ? Math.ceil(maximumWeight + padding) : 200;
    const maxCalories = Math.max(1, data.calorieGoal, ...data.days.map(day => day.calories));
    const magnitude = 10 ** Math.floor(Math.log10(maxCalories / 4));
    const step = [1, 2, 5, 10].find(value => value * magnitude >= maxCalories / 4) * magnitude;
    const calorieHigh = step * 4;
    const x = index => left + index * (right - left) / (data.days.length - 1);
    const weightY = weight => bottom - (weight - low) / (high - low) * (bottom - top);
    const calorieY = calories => bottom - calories / calorieHigh * (bottom - top);
    chart.append(node('text', { x: left, y: 14, class: 'monthly-weight-label' }, 'Weight (lb)'));
    chart.append(node('text', { x: right, y: 14, 'text-anchor': 'end', class: 'monthly-calories-label' }, 'Calories'));
    for (let i = 0; i <= 4; i++) {
      const y = bottom - (bottom - top) * i / 4;
      chart.append(node('line', { x1: left, x2: right, y1: y, y2: y, class: 'chart-grid' }));
      chart.append(node('text', { x: left - 10, y: y + 4, 'text-anchor': 'end', class: 'monthly-weight-label' }, formatNumber(low + (high - low) * i / 4)));
      chart.append(node('text', { x: right + 10, y: y + 4, class: 'monthly-calories-label' }, formatNumber(step * i)));
    }
    const goalY = calorieY(data.calorieGoal);
    const goalLine = node('line', { x1: left, x2: right, y1: goalY, y2: goalY, class: 'monthly-goal-line' });
    goalLine.append(node('title', {}, `Calorie goal: ${formatNumber(data.calorieGoal)}`));
    chart.append(goalLine);
    document.getElementById('calorie-goal-legend').textContent = `Goal: ${formatNumber(data.calorieGoal)} cal`;
    const caloriePoints = [], weightPoints = [];
    const dots = [];
    data.days.forEach((day, index) => {
      const cx = x(index);
      caloriePoints.push(`${cx},${calorieY(day.calories)}`);
      const calorieDot = node('circle', { cx, cy: calorieY(day.calories), r: 2.7, class: 'monthly-calorie-point' });
      calorieDot.append(node('title', {}, `${day.date}: ${formatNumber(day.calories)} calories`));
      dots.push(calorieDot);
      if (day.weight !== null) {
        weightPoints.push(`${cx},${weightY(day.weight)}`);
        const dot = node('circle', { cx, cy: weightY(day.weight), r: 3.5, class: 'monthly-weight-point' });
        dot.append(node('title', {}, `${day.date}: ${formatNumber(day.weight)} lb`));
        dots.push(dot);
      }
      const dayNumber = index + 1;
      if (dayNumber === 1 || dayNumber % 5 === 0 || dayNumber === data.days.length) {
        // Avoid two nearly overlapping labels at the end of 31-day months.
        if (dayNumber === 30 && data.days.length === 31) return;
        chart.append(node('text', { x: cx, y: bottom + 23, 'text-anchor': 'middle', class: 'chart-day' }, dayNumber));
      }
    });
    chart.append(node('polyline', { points: caloriePoints.join(' '), class: 'monthly-calorie-line' }));
    if (weightPoints.length) chart.append(node('polyline', { points: weightPoints.join(' '), class: 'monthly-weight-line' }));
    chart.append(...dots);
    chart.setAttribute('aria-label', `${label.textContent}. Weight on left axis in pounds, calories on right axis. Dashed calorie goal line at ${formatNumber(data.calorieGoal)} calories. ${data.days.map(day => `${day.date}: ${day.weight === null ? 'no weight recorded' : `${formatNumber(day.weight)} lb`}, ${formatNumber(day.calories)} calories`).join('; ')}`);
    status.textContent = weights.length ? '' : 'No weight recorded this month. Save a weight in the daily log.';
  }

  async function refreshMonth() {
    const current = ++request;
    const requestedMonth = month;
    updateMonth();
    weightRange.textContent = '— → —';
    weightRange.title = '';
    averageWeight.textContent = '—';
    weightCount.textContent = 'Loading weights…';
    status.textContent = 'Loading monthly statistics…';
    try {
      const data = await window.calo.getMonthlyStatistics(requestedMonth);
      if (current !== request || requestedMonth !== month) return;
      render(data);
    } catch {
      if (current === request) {
        status.textContent = 'Could not load this month. Reopen Statistics to retry.';
        weightCount.textContent = 'Weights unavailable';
      }
    }
  }
  function changeMonth(value) {
    month = value;
    ++request;
    chart.replaceChildren();
    weightRange.textContent = '— → —';
    weightRange.title = '';
    averageWeight.textContent = '—';
    weightCount.textContent = 'Loading weights…';
    document.getElementById('calorie-goal-legend').textContent = 'Calorie goal';
    chart.setAttribute('aria-label', 'Monthly weight and calories, loading');
    updateMonth();
    if (!page.hidden) refreshMonth();
  }
  previous.addEventListener('click', () => changeMonth(CaloDate.shiftMonth(month, -1)));
  next.addEventListener('click', () => changeMonth(CaloDate.shiftMonth(month, 1)));
  window.addEventListener('selected-date-changed', () => changeMonth(`${getSelectedDate().slice(0, 7)}-01`));
  window.addEventListener('statistics-opened', refreshMonth);
  for (const event of ['food-logged', 'food-log-changed', 'weight-saved', 'goal-saved', 'focus']) {
    window.addEventListener(event, () => { if (!page.hidden) refreshMonth(); });
  }
  setInterval(() => { if (!page.hidden) refreshMonth(); }, 30000);
  updateMonth();
})();
