// Rebuild legacy unit constraints without changing IDs, nutrition, or saved logs.
function migrateServingUnits(database) {
  database.exec('BEGIN');
  try {
    for (const table of ['restaurant_foods', 'food_log', 'foods']) {
      const { sql } = database.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
      if (sql.includes("'serving'")) continue;
      const indexes = database.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL").all(table);
      const updated = sql.replace(/IN\s*\(\s*'g'\s*,\s*'ml'\s*\)/g, "IN ('g', 'ml', 'serving')");
      if (updated === sql) throw new Error(`Unrecognized unit constraint in ${table}.`);
      database.exec(updated.replace(table, `${table}_serving_migration`));
      database.exec(`INSERT INTO ${table}_serving_migration SELECT * FROM ${table}`);
      database.exec(`DROP TABLE ${table}`);
      database.exec(`ALTER TABLE ${table}_serving_migration RENAME TO ${table}`);
      for (const index of indexes) database.exec(index.sql);
    }
    database.exec('COMMIT');
  } catch (error) { database.exec('ROLLBACK'); throw error; }
}

module.exports = { migrateServingUnits };
