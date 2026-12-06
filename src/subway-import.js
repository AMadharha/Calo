const path = require('node:path');
const { parseCsv } = require('./csv');
const { readRestaurantFoods, importRestaurant } = require('./restaurant-import');
const filePath = path.join(__dirname, '..', 'fast_food_data', 'subway.csv');
const options = { source: 'subway', adaptRow: row => ({ ...row, source: 'subway',
  external_key: JSON.stringify([row.market, row.section, row.subcategory, row.item_name]),
  serving_size: row.serving_size_g, serving_unit: 'g',
}) };
function readSubwayFoods(file = filePath) { return readRestaurantFoods(file, options); }
function importSubway(database) { return importRestaurant(database, filePath, options); }
module.exports = { parseCsv, readSubwayFoods, importSubway };
