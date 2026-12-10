const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { mkdirSync } = require('node:fs');
const path = require('node:path');
const { openDatabase, closeDatabase, getSettings, saveSettings, getCalorieCalculator, saveCalorieCalculator, getDashboard, saveGoal, listFoods, getFood, createFood, updateFood, deleteFood, logFood, quickAddFood, getLog, deleteLogEntry, getWeeklyStatistics, getWeight, saveWeight, getMonthlyStatistics } = require('./database');

const { exportNutrition } = require('./nutrition-export');
let mainWindow;

if (process.platform === 'win32') {
  const alternateProfile = app.commandLine.getSwitchValue('user-data-dir');
  // Keep using the development profile even if the installer changes the app name.
  const userDataPath = alternateProfile ? path.resolve(alternateProfile) : path.join(app.getPath('appData'), 'calo');
  mkdirSync(userDataPath, { recursive: true });
  app.setPath('userData', userDataPath);
  app.setAppUserModelId('com.calo.desktop');
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 960,
    height: 640,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    title: 'Calo',
    icon: path.join(__dirname, 'renderer', 'assets', 'logos', 'calo-logo.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenu(null);
  mainWindow.on('closed', () => { mainWindow = null; });
  await mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(async () => {
  openDatabase(app.getPath('userData'));
  ipcMain.handle('nutrition:export', (_event, date) => exportNutrition(mainWindow, date));
  ipcMain.handle('settings:get', () => getSettings());
  ipcMain.handle('settings:save', (_event, input) => saveSettings(input));
  ipcMain.handle('dashboard:get', (_event, date) => getDashboard(date));
  ipcMain.handle('goal:save', (_event, metric, goal) => saveGoal(metric, goal));
  ipcMain.handle('foods:list', (_event, source) => listFoods(source));
  ipcMain.handle('foods:get', (_event, id) => getFood(id));
  ipcMain.handle('foods:create', (_event, food) => createFood(food));
  ipcMain.handle('foods:update', (_event, id, food) => updateFood(id, food));
  ipcMain.handle('foods:delete', (_event, id) => deleteFood(id));
  ipcMain.handle('foods:log', (_event, id, amount, date) => logFood(id, amount, date));
  ipcMain.handle('log:quick-add', (_event, food, date) => quickAddFood(food, date));
  ipcMain.handle('log:get', (_event, date) => getLog(date));
  ipcMain.handle('log:delete', (_event, id) => deleteLogEntry(id));
  ipcMain.handle('statistics:week', (_event, date) => getWeeklyStatistics(date));
  ipcMain.handle('statistics:month', (_event, date) => getMonthlyStatistics(date));
  ipcMain.handle('calorie-calculator:get', () => getCalorieCalculator());
  ipcMain.handle('calorie-calculator:save', (_event, draft) => saveCalorieCalculator(draft));
  ipcMain.on('calorie-calculator:flush', (event, draft) => {
    try { event.returnValue = saveCalorieCalculator(draft); }
    catch (error) {
      console.error('Could not flush the calorie calculator:', error);
      event.returnValue = null;
    }
  });
  ipcMain.handle('weight:get', (_event, date) => getWeight(date));
  ipcMain.handle('weight:save', (_event, date, pounds) => saveWeight(date, pounds));
  await createWindow();
}).catch((error) => {
  console.error('Calo failed to start:', error);
  dialog.showErrorBox('Calo could not start', error.message);
  app.exit(1);
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => closeDatabase());
