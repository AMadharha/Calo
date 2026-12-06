const { nutrients } = require('./food-model');
const { sources, dailyValues, male19To30Recommendations, dietaryReferenceSource, labelBenchmarks, activityLabels, assessMaintenance } = require('./nutrition-reference');
const { torontoDate } = require('./date-utils');
const { normalizeAge } = require('./report-profile');

const number = new Intl.NumberFormat('en-CA', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const list = new Intl.ListFormat('en-CA');
function fmt(value) {
  const formatted = number.format(value);
  return value > 0 && formatted === '0.0' ? '<0.01' : formatted;
}
const valid = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const positive = value => valid(value) && value > 0;
const macroGoals = { calories: 'calories', protein: 'protein', carbohydrates: 'carbs', totalFat: 'fat' };
const dash = '\u2014';

const reportNutrients = nutrients.flatMap(nutrient => {
  if (nutrient.key === 'addedSugars') return [];
  if (nutrient.key === 'transFat') {
    return [nutrient, { key: 'saturatedAndTransFat', label: 'Saturated Fat + Trans Fat' }];
  }
  return [nutrient];
});

function nutrientRule(key, goals, recommendations) {
  const goal = goals[macroGoals[key]];
  if (positive(goal)) {
    return key === 'protein' ? { kind: 'protein', value: goal }
      : { kind: 'range', value: goal, low: goal * 0.9, high: goal * 1.1 };
  }
  if (Object.hasOwn(dailyValues, key)) {
    const amount = recommendations?.[key] ?? dailyValues[key];
    return { kind: 'intake', value: amount / dailyValues[key] * 100 };
  }
  return labelBenchmarks[key];
}

function comparisonRow(key, label, amount, rule) {
  const micro = Object.hasOwn(dailyValues, key);
  const unit = key === 'calories' ? 'kcal' : ['cholesterol', 'sodium', 'potassium'].includes(key) ? 'mg' : 'g';
  const suffix = micro ? '%' : ` ${unit}`;
  const logged = fmt(amount) + suffix;
  if (!rule) return { key, label, logged, target: dash, status: dash, color: '' };

  const difference = amount - rule.value;
  const limit = rule.kind === 'limit';
  const target = (limit ? '≤' : '') + fmt(rule.value) + suffix;
  const formattedDifference = fmt(Math.abs(difference));
  const changeUnit = micro ? (formattedDifference === fmt(1) ? 'percentage point' : 'percentage points') : unit;
  const change = `${formattedDifference} ${changeUnit}`;
  let color;
  let status;
  if (limit) {
    color = difference < 0 ? 'green' : difference > 0 ? 'red' : '';
    status = difference === 0 ? 'At limit' : `${change} ${difference > 0 ? 'over' : 'remaining'}`;
  } else {
    color = rule.kind === 'range'
      ? (amount < rule.low ? 'amber' : amount > rule.high ? 'red' : 'green')
      : (difference < 0 ? 'red' : 'green');
    status = difference < 0 ? `${change} remaining`
      : difference === 0 || rule.kind === 'intake' ? 'Goal met' : `${change} above goal`;
  }
  return { key, label, logged, target, status, color };
}

function buildReport({ entries, goals = {}, profile = {}, now = new Date(), date = torontoDate(now) }) {
  const totals = {};
  for (const { key } of nutrients) {
    if (key === 'addedSugars') continue;
    // Log snapshots already contain the amount eaten, including portion-scaled micronutrient percentages.
    totals[key] = entries.reduce((total, entry) => {
      const amount = entry.nutrients?.[key];
      return valid(amount) ? total + amount : total;
    }, 0);
  }
  totals.saturatedAndTransFat = totals.saturatedFat + totals.transFat;
  const age = normalizeAge(profile.age);
  const recommendations = profile.sex === 'male' && age >= 19 && age <= 30 ? male19To30Recommendations : null;
  const rows = reportNutrients.map(({ key, label }) => comparisonRow(key,
    key === 'sugars' ? 'Total Sugar' : label.replace(/\s*\([^)]*\)/, '').replace('Fiber', 'Fibre'),
    totals[key], nutrientRule(key, goals, recommendations)));
  const { estimate: maintenance, ageIneligible, missingSettings, missingWeight } = assessMaintenance({ ...profile, age });
  return {
    date,
    dateLabel: new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', dateStyle: 'full' }).format(new Date(`${date}T12:00:00Z`)),
    rows, entries, maintenance, ageIneligible, missingSettings, missingWeight,
    usesRecommendedMicronutrientTargets: Boolean(recommendations),
    activity: activityLabels[profile.activityLevel], weight: profile.latestWeight,
  };
}

const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
function maintenanceText(report) {
  if (report.maintenance !== null) {
    return `${fmt(report.maintenance)} kcal/day using ${report.activity.toLowerCase()} activity and ${fmt(report.weight.pounds)} lb recorded ${report.weight.date}.`;
  }
  if (report.ageIneligible) return 'Available for adults aged 19 and over.';
  const actions = [];
  if (report.missingSettings.length) actions.push(`add ${list.format(report.missingSettings)} in Settings`);
  if (report.missingWeight) actions.push('record a weight');
  return `To see an adult estimate, ${list.format(actions)}.`;
}

function reportHtml(report) {
  const reportSources = report.usesRecommendedMicronutrientTargets ? [...sources, dietaryReferenceSource] : sources;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Daily Nutrition Report</title><style>
  @page { size: A4; margin: 16mm; }
  body { font: 12px 'Segoe UI', sans-serif; color: oklch(0.29 0.025 155); }
  h1 { font-size: 25px; margin: 0 0 6px; } h2 { font-size: 16px; break-after: avoid; }
  p { line-height: 1.5; } table { width: 100%; border-collapse: collapse; table-layout: fixed; font-variant-numeric: tabular-nums; }
  th, td { text-align: left; padding: 7px 8px; border-bottom: 1px solid rgb(0 0 0 / 0.12); overflow-wrap: anywhere; }
  th { background: oklch(0.96 0.01 155); } tr, li { break-inside: avoid; } thead { display: table-header-group; }
  .green { color: oklch(0.43 0.09 155); } .red { color: oklch(0.48 0.16 25); } .amber { color: oklch(0.48 0.10 75); }
  .table-notes { font-size: 11px; } .table-notes p { margin: 5px 0; }
  .notes { break-before: page; } li { margin-bottom: 8px; line-height: 1.5; } a { color: inherit; overflow-wrap: anywhere; }
  </style></head><body>
  <h1>Daily Nutrition Report</h1><p>${escape(report.dateLabel)}</p>
  <p><strong>Estimated maintenance</strong> ${escape(maintenanceText(report))}</p>
  ${report.entries.length ? '' : '<p>No food logged on this date.</p>'}
  <table><thead><tr><th style="width:23%">Nutrient</th><th style="width:15%">Logged</th><th style="width:23%">Target or limit</th><th>Status</th></tr></thead>
  <tbody>${report.rows.map(row => `<tr><td>${escape(row.label)}</td><td>${escape(row.logged)}</td><td>${escape(row.target)}</td><td class="${row.color}">${escape(row.status)}</td></tr>`).join('')}</tbody></table>
  <div class="table-notes">
    <p>Blank nutrient fields count as zero in this report.</p>
  </div>
  <section class="notes"><h2>Logged foods</h2>${report.entries.length ? `<ul>${report.entries.map(entry => `<li>${escape(entry.name)}${entry.brand ? ` (${escape(entry.brand)})` : ''}: ${escape(fmt(entry.amount))} ${escape(entry.unit)}</li>`).join('')}</ul>` : '<p>No food logged on this date.</p>'}
  <h2>Reading this report</h2><p>Calo uses your saved calorie and macro goals first. Saved calorie, carbohydrate, and total fat goals use a ±${fmt(10)}% color tolerance.</p>
  <p>${report.usesRecommendedMicronutrientTargets ? "The five percentage targets use Health Canada's recommended intakes for men aged 19–30, expressed as a share of the Canadian food-label Daily Values. The other benchmarks use the adult food-label Daily Values." : "The other benchmarks use Health Canada's adult food-label Daily Values."} Calo adds the vitamin and mineral percentages recorded for each portion. ${fmt(100)}% represents one label Daily Value.</p>
  <p>The maintenance equation applies to non-pregnant, non-lactating adults aged 19 and over.</p>
  <h2>Sources</h2><ul>${reportSources.map(([name, url]) => `<li><a href="${url}">${escape(name)}</a></li>`).join('')}</ul></section></body></html>`;
}
module.exports = { buildReport, reportHtml };
