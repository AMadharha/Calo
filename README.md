# Calo

Calo is an offline calorie tracker for Windows. It includes a daily food and weight log, editable nutrition goals, searchable Canadian restaurant catalogs, and PDF nutrition reports. Calo stores personal data in a local SQLite database.

## Setup on Windows

Install Node.js 22.12 or newer with npm. Open PowerShell in the Calo project folder and run the following commands.

```powershell
npm.cmd ci
npx.cmd --no install-electron
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
npm.cmd start
```

The `.cmd` commands work with PowerShell's default script execution policy. Installing dependencies and the Electron runtime requires internet access. Calo runs offline after setup.

## Windows installer

From the project folder on Windows x64, build the NSIS setup wizard with the locked dependencies.

```powershell
npm.cmd ci
npm.cmd run dist:win
```

The result is `release/Calo Setup <version>.exe`. The installer defaults to the current user, lets you choose the installation folder, and adds **Calo** shortcuts to the desktop and Start menu. Calo's frontend is served from the packaged local files. Building the installer may download Electron and NSIS, and installing and running the finished app works offline.

Development and installed copies both use `%APPDATA%\calo\calo.sqlite`, regardless of the installation folder. Close Calo and back up the whole `%APPDATA%\calo` folder before transitioning. Keep any SQLite sidecar files with the database. Then run the setup wizard and open **Calo** from the Start menu. A Windows account without that profile starts with empty logs and default goals. Updating or uninstalling Calo preserves the profile by default.

To open a backup or a separate profile, close Calo and copy the complete profile to a separate writable folder. Launch the installed executable with an explicit folder, for example:

```powershell
& "$env:LOCALAPPDATA\Programs\Calo\Calo.exe" '--user-data-dir=C:\CaloProfileCopy'
```

Use the executable from the folder you selected in setup and the folder containing the copied `calo.sqlite`. Starting Calo normally from the Start menu uses the original profile again.

## Tests

Run `npm.cmd test` from the project folder. The suite uses temporary databases and covers food imports, portion scaling, logs, reports, settings, and Toronto date handling.

## Files

- `src/main.js` manages the Electron window and app lifecycle.
- `src/preload.js` exposes Calo's app APIs to the isolated renderer.
- `src/renderer/` contains the desktop interface and offline assets.
- `src/database.js` manages local storage through Electron's bundled `node:sqlite`.
- `fast_food_data/` contains the bundled restaurant catalogs and CSV template.
- `tests/` contains the Node.js test suite.

## Local data

Calo stores `calo.sqlite` in Electron's user data directory, normally `%APPDATA%\calo` on Windows. The database contains your logs, saved foods, weight readings, and settings. The project includes restaurant catalogs and source references. Tests generate their own temporary databases.

## Overview

Initial goals are 2,000 kcal, 150 g protein, 250 g carbs, and 65 g fat. Goals apply every day, and daily totals use Toronto calendar dates.

Double-click a goal to edit it; Enter or clicking away saves it. Escape cancels. Keyboard users can focus a goal and press Enter or Space to edit. Goals must be positive numbers no greater than 100,000. Rings show consumed nutrients divided by the goal, capped at a full circle. Days without totals show zero.

Both the overview rings and the compact rings show the selected day's intake with a smaller `/goal` below it. The nutrient name and signed difference appear below each ring. Double-click the goal in either size or edit all four goals from Overview's Settings.

The app opens on today's `America/Toronto` date (EST in winter, EDT in summer). The arrows beside the header date move one calendar day backward or forward. The selected date is shared across tabs and controls the overview, compact rings, and daily log. If you stay on today, the app follows Toronto midnight; a different selected date stays selected. Saved foods and goals are shared across dates. The window is fixed at 960 × 640; resizing, maximizing, and fullscreen are disabled.

## My Food

Open **Food Database → My Food** to search your saved foods by name or brand and view their nutrition. **Create New Food** opens a form with brand, food name, serving size in grams, millilitres, or servings, and 20 nutrition fields. Brand and unknown nutrients can be left blank; a blank nutrient is shown as a dash, not zero. Protein and carbohydrates are entered in grams.

The pencil and trash icons beside a selected food's name edit and delete it. Hover for their labels. Editing pre-fills every field; **Save Food** updates the existing entry, while **Cancel** discards the edits. Deletion requires confirmation in a popup; Cancel or Escape keeps the food.

The **Normalize to 100** button multiplies every entered nutrient (including vitamin percentages) by `100 / serving size`, rounds to two decimal places, and changes the serving size to 100. It preserves blank values and the selected unit. This only updates the form; **Save Food** writes the food to the local `foods` SQLite table and selects it in the list. Creating a food does not log consumption.

## Logging food

The **Today** link below the header date returns to the current Toronto calendar date on any tab.

Beside a selected food's name, enter the amount eaten in its saved unit (grams, millilitres, or servings). Every nutrition value previews that portion immediately. Click the clipboard icon (**Log food**) to add it to the selected date's log and update the overview rings. The date is captured when you click Log, even if you navigate to another date while saving. The amount and nutrition display then reset to the saved serving size. Invalid or empty amounts cannot be logged.

The bottom navigation has separate **Overview** and **Today's Log** buttons (the latter becomes **Daily Log** for other dates). The log shows that date's saved portions with their calories and macros. Its trash buttons delete individual log entries and update that date's overview totals without deleting the saved food. Each log entry stores a nutrition snapshot, so later food edits or deletion do not alter logged meals. Unknown nutrients stay blank in the log and contribute nothing to the totals.

Calo shows up to two decimal places for amounts and nutrients, including past log entries. Totals use the values stored in the log.

## Statistics

Statistics shows daily calorie bars for Monday through Sunday of the week containing the selected header date. The dashed line marks your daily calorie goal. The daily average on the right is the week's total divided by seven, including unlogged days as zero. Date navigation changes the displayed week. Values use the same stored totals as the overview and reflect logged-food additions and deletions.

Below the weekly chart, a monthly line chart shows weight in pounds on the left axis and daily calories on the right. Click **Weight (lb)** or **Calories** in the legend to hide or show that line and its dots. The month arrows browse independently of the header date. Changing the header date resets the chart to that date's month. The weight line connects recorded readings across days without an entry. Days without calories use zero. Scroll within Statistics to view the lower chart.

Beside the monthly chart, **Start weight → end weight** shows the first and last recorded weights in the displayed month. **Average weight** averages only recorded days. Both use pounds; an empty month shows dashes, and a single reading is both the start and end weight. Hover over the start/end values to see their dates.

On the daily log, the **Weight** field beside the heading saves automatically on Enter or when it loses focus. Editing it updates that date's reading. Invalid or blank input does not overwrite a saved weight. Weights persist in the local `daily_weight` table, and saving keeps the field's original date even if you navigate while the save is finishing.

The **Calorie Calculator** below the charts estimates maintenance, resting calories, and calories for weekly weight changes. On first use it fills in available Settings and the latest recorded weight. It then saves its own inputs and unit preference, including blank fields. Calo calculates the estimates offline using the equations and result format from [Calculator.net](https://www.calculator.net/calorie-calculator.html). The card is informational and separate from your goals and PDF reports.

## Subway

**Food Database → Subway** uses the same searchable list and portion preview/logging controls as My Food, without create, edit, or delete controls. Startup imports `fast_food_data/subway.csv` into a separate restaurant catalog; matching source entries are updated without duplicates or changes to personal foods and existing logs.

The import maps serving grams, calories, protein, carbohydrates, fats, cholesterol, sodium, fiber, sugars, calcium, and iron. Nutrients absent from the CSV stay unknown. Serving notes and source metadata are preserved. Salt and Pepper have source serving weights of 0 g: their nutrition is viewable, but gram-based logging is disabled because it cannot be scaled reliably.

## Wendy's and shared restaurant imports

**Food Database → Wendy's** opens 56 items from `fast_food_data/wendys.csv`, with search, nutrition previews, and logging. These items use portions: enter `1` for a full serving, `0.5` for half, or `2` for two. The CSV does not provide gram weights. Unknown nutrients stay blank and source qualifications are shown with the nutrition.

Startup imports the restaurant catalogs through `src/restaurant-import.js`. Subway uses a small adapter to preserve its original columns and database keys. Wendy's uses the shared CSV template, with a `wendys` source override because its source column contains a descriptive label. Repeat imports update matching entries without duplicating foods or changing past logs. Existing databases automatically gain support for the `serving` unit while retaining saved data.

**Food Database → McDonald's** opens 95 items from `fast_food_data/mcdonalds.csv` using the same importer, with a `mcdonalds` source override. The source's `mL` unit is normalized to `ml`; serving weights and nutrition remain unchanged. Search, portion previews, and logging work in each item's listed unit.

Restaurant logos load offline. Their download URLs and retrieval dates are recorded in [the logo sources file](src/renderer/assets/logos/sources.json). Nutrition sources are recorded in each catalog's CSV.

## Quick add

Use **Quick add** beside the daily log heading to enter a food name, optional brand, amount eaten, unit, and nutrition. Nutrition values describe the entire amount entered. **Add** writes only a log entry for the date displayed when the dialog opened; it never creates a My Food entry. Unknown nutrients stay blank. Cancel discards the draft, and failed saves keep it available to retry.

## Taco Bell

**Food Database → Taco Bell** loads 111 entries from `fast_food_data/tacobell.csv` at startup. Gram portions retain their weights. Fluid-ounce drink portions and sauce packets are logged as servings, with their original sizes shown in the serving notes. Repeat imports preserve IDs and existing logs.

## Pizza Pizza

**Food Database → Pizza Pizza** loads 174 entries from `fast_food_data/pizza_pizza.csv` at startup. Gram portions retain their weights. For slices, dip cups, orders, and pieces, enter `1` for the portion described in the serving notes. For example, the Large Poutine entry covers half an order, so `2` logs a full order. Unpublished nutrient values remain blank.

## Popeyes

**Food Database → Popeyes** loads 67 entries from the November 2025 Popeyes Canada catalog in `fast_food_data/popeyes.csv`. One serving is the full portion described in the serving notes. For example, `0.5` logs three wings for an item listed as six pieces. Popcorn Shrimp is logged in grams.

## KFC

**Food Database → KFC** loads 95 Canadian entries from `fast_food_data/kfc.csv` at startup. One serving covers the full portion described in the serving notes, so `0.5` logs five wings for the 10-piece item. Drinks with a published volume are logged in millilitres.

## Dairy Queen

**Food Database → Dairy Queen** loads 321 Canadian entries from `fast_food_data/dairy_queen.csv` at startup. One serving covers the size described for the item. For example, enter `0.25` for one quarter of a whole cake. Treatzza Pizza slices and whole pizzas are listed separately.

## Little Caesars

**Food Database → Little Caesars** loads 115 Canadian entries from `fast_food_data/little_caesars.csv` at startup. Pizza is logged by the slice, so enter `2` for two slices. For items such as Crazy Bread, one serving is the full order described in the serving notes.

## Domino's

**Food Database → Domino's** loads 719 Canadian entries from `fast_food_data/dominos.csv` at startup. One serving covers the portion stated in the serving notes. For example, the personal hand-tossed cheese pizza lists two slices per serving, so `0.5` logs one slice. Crusts, sauces, and other pizza ingredients are listed separately from complete pizzas.

## Profile settings

On Overview, the gear at the top right opens Settings. Edit your daily nutrition goals, sex, age, activity level, and height. Settings are stored locally and shared across dates. The popup shows the latest dated weight entry in pounds and its recorded date as read-only text. Add or change weight through the daily log. Cancel or Escape closes without saving.

## Daily nutrition PDF

In Statistics, **Export Nutrition PDF** uses the date selected in the header and opens the native Save As dialog. The PDF includes that day's nutrient totals and logged portions, an estimated maintenance value, and links to the bundled references. Calo generates it offline. Cancelling creates no file.

For the PDF, blank nutrients count as zero. Saved Calo goals take priority for calories, protein, carbs, and total fat. Saved calorie, carb, and fat goals use a 10% color tolerance. Other benchmarks use Health Canada's adult food-label Daily Values, including a 75 g total fat limit when no fat goal is set. Saturated fat and trans fat share a 20 g limit. The Total Sugar row uses the logged total sugar amount.

The report adds the logged percentages for calcium, iron, and vitamins A, C, and D. For male profiles aged 19–30, their targets are Health Canada's recommended intakes expressed as percentages of the Canadian label Daily Values. Other profiles use 100% DV for these five targets. The maintenance estimate uses your age, sex, latest weight, height, and activity level.

The optional CSV column `nutrient_context_json` accepts an object keyed by vitaminA, vitaminC, calcium, iron, or vitaminD. Each entry requires `unit` and documented `provenance`, with `absolute` and/or a positive `dailyValue`. Vitamin A may also provide `preformed`. Units are mg except vitamin A (micrograms RAE, stored as `µg RAE`) and vitamin D (`µg`). Amounts describe the row serving. Calo retains original values and provenance in food and log records. Legacy logs can recover documented context from a unique matching food and portion fingerprint.
