const { BrowserWindow, dialog } = require('electron');
const { writeFile } = require('node:fs/promises');
const { getSettings, getDashboard, getLog } = require('./database');
const { calendarDate } = require('./date-utils');
const { buildReport, reportHtml } = require('./nutrition-report');
let busy = false;
async function exportNutrition(parent, selectedDate) {
  if (busy) return { status: 'busy' };
  busy = true;
  let window;
  try {
    // Capture the selected day's complete log before opening the Save As dialog.
    const date = calendarDate(selectedDate);
    const report = buildReport({ date, entries: getLog(date).entries, goals: getDashboard(date).goals, profile: getSettings() });
    const choice = await dialog.showSaveDialog(parent, { title: 'Export Nutrition PDF',
      defaultPath: `Calo-Nutrition-${date}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (choice.canceled || !choice.filePath) return { status: 'cancelled' };
    window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } });
    await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(reportHtml(report))}`);
    const buffer = await window.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true });
    await writeFile(choice.filePath, buffer);
    return { status: 'saved', date, empty: !report.entries.length };
  } catch (error) {
    console.error('Nutrition export failed:', error);
    return { status: 'error' };
  } finally { window?.destroy(); busy = false; }
}
module.exports = { exportNutrition };
