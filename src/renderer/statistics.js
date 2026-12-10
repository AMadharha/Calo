(() => {
  const page = document.getElementById('statistics-page');
  const chart = document.getElementById('weekly-calories-chart');
  const average = document.getElementById('weekly-average');
  const goalLegend = document.getElementById('calorie-goal-legend');
  const status = document.getElementById('statistics-status');
  const { formatNumber } = window.CaloNumber;
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  let request = 0;

  function element(tag, attributes, text) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function render(data, date) {
    chart.replaceChildren();
    average.textContent = formatNumber(data.average);
    const goal = formatNumber(data.calorieGoal);
    goalLegend.textContent = `Daily goal: ${goal} cal`;
    goalLegend.hidden = false;
    const highest = Math.max(1, data.calorieGoal, ...data.days.map(day => day.calories));
    const magnitude = 10 ** Math.floor(Math.log10(highest / 4));
    const step = [1, 2, 5, 10].find(value => value * magnitude >= highest / 4) * magnitude;
    const maximum = step * 4;
    const left = 58, right = 548, top = 30, bottom = 222;
    const calorieY = calories => bottom - calories / maximum * (bottom - top);
    chart.append(element('text', { x: left, y: 13, class: 'chart-unit' }, 'Calories'));
    for (let i = 0; i <= 4; i++) {
      const y = bottom - (bottom - top) * i / 4;
      chart.append(element('line', { x1: left, x2: right, y1: y, y2: y, class: 'chart-grid' }));
      chart.append(element('text', { x: left - 9, y: y + 4, 'text-anchor': 'end', class: 'chart-tick' }, formatNumber(step * i)));
    }
    const goalY = calorieY(data.calorieGoal);
    const goalLine = element('line', { x1: left, x2: right, y1: goalY, y2: goalY, class: 'weekly-goal-line' });
    goalLine.append(element('title', {}, `Daily calorie goal: ${goal}`));
    chart.append(goalLine);
    const descriptions = [];
    data.days.forEach((day, index) => {
      const center = left + (index + 0.5) * (right - left) / 7;
      const y = calorieY(day.calories);
      const description = `${labels[index]}, ${day.date}: ${formatNumber(day.calories)} calories`;
      descriptions.push(description);
      const bar = element('rect', {
        x: center - 19, y, width: 38, height: bottom - y,
        class: day.date === date ? 'calorie-bar selected-day' : 'calorie-bar', 'data-date': day.date,
      });
      bar.append(element('title', {}, description));
      chart.append(bar);
      chart.append(element('text', { x: center, y: y - 7, 'text-anchor': 'middle', class: 'chart-value' }, formatNumber(day.calories)));
      chart.append(element('text', { x: center, y: bottom + 24, 'text-anchor': 'middle', class: day.date === date ? 'chart-day selected-day' : 'chart-day' }, labels[index]));
    });
    chart.setAttribute('aria-label', `Daily calories, Monday to Sunday. Dashed line at the daily goal of ${goal} calories. ${descriptions.join('. ')}. Average ${formatNumber(data.average)} calories per day.`);
  }

  async function refreshStatistics() {
    const current = ++request;
    const date = getSelectedDate();
    status.textContent = 'Loading weekly calories…';
    try {
      const data = await window.calo.getWeeklyStatistics(date);
      if (current !== request || date !== getSelectedDate()) return;
      render(data, date);
      status.textContent = data.total === 0 ? 'No calories recorded this week.' : '';
    } catch {
      if (current === request) status.textContent = 'Could not load this week. Reopen Statistics to retry.';
    }
  }
  window.addEventListener('statistics-opened', refreshStatistics);
  window.addEventListener('selected-date-changed', () => {
    ++request;
    chart.replaceChildren();
    chart.setAttribute('aria-label', 'Weekly calories, loading');
    average.textContent = '—';
    goalLegend.hidden = true;
    if (!page.hidden) refreshStatistics();
  });
  for (const event of ['food-logged', 'food-log-changed', 'goal-saved', 'focus']) {
    window.addEventListener(event, () => { if (!page.hidden) refreshStatistics(); });
  }
  setInterval(() => { if (!page.hidden) refreshStatistics(); }, 30000);
})();
