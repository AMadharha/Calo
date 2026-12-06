const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,rmSync,writeFileSync}=require('node:fs');
const {tmpdir}=require('node:os');
const path=require('node:path');
const api=require('../src/database');
const {nutrients}=require('../src/food-model');
const {buildReport}=require('../src/nutrition-report');
const {matchingContext}=require('../src/nutrient-recovery');
const {readRestaurantFoods}=require('../src/restaurant-import');
const food=(values={},context)=>({name:'Verified fixture',brand:'Test',servingSize:100,servingUnit:'g',nutrients:{...Object.fromEntries(nutrients.map(n=>[n.key,null])),...values},nutrientContext:context});

test('a 20 lb weight change refreshes maintenance and preserves goals and age-based targets', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'calo-maintenance-'));
  try {
    api.openDatabase(directory);
    const profile = { sex: 'male', age: 23, heightFeet: 6, heightInches: 0 };
    api.saveSettings(profile);
    api.saveGoal('calories', 1950);
    api.saveGoal('protein', 155);
    api.saveWeight('2026-12-01', 180);
    const snapshot = () => buildReport({ entries: [], goals: api.getDashboard('2026-12-02').goals, profile: api.getSettings() });
    assert.equal(snapshot().maintenance, null);
    api.saveSettings({ ...profile, activityLevel: 'low-active' });
    const before = snapshot();
    api.saveWeight('2026-12-02', 160);
    const after = snapshot();
    assert.ok(Math.abs(before.maintenance - (581.47 - 10.83 * 23 + 8.30 * 182.88 + 14.94 * (180 * 0.45359237))) < 1e-9);
    assert.ok(Math.abs(before.maintenance - after.maintenance - 14.94 * (20 * 0.45359237)) < 1e-9);
    assert.deepEqual(after.rows.map(row => row.target), before.rows.map(row => row.target));
    assert.equal(after.rows.find(row => row.key === 'calories').target, '1,950.0 kcal');
    assert.equal(after.rows.find(row => row.key === 'protein').target, '155.0 g');
    assert.equal(after.rows.find(row => row.key === 'vitaminC').target, '100.0%');
    api.closeDatabase();
    api.openDatabase(directory);
    assert.equal(snapshot().maintenance, after.maintenance);
    assert.equal(api.getSettings().activityLevel, 'low-active');
  } finally {
    api.closeDatabase();
    assert.equal(path.dirname(directory), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('calo-maintenance-'));
    rmSync(directory, { recursive: true, force: true });
  }
});
test('saved profile and report benchmarks survive a restart',()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'calo-report-regression-'));
 try{
  api.openDatabase(dir);api.saveSettings({sex:'male',heightFeet:6,heightInches:0,age:'23'});
  api.saveGoal('calories',1950);api.saveGoal('protein',155);
  api.quickAddFood(food({calories:1362.7,protein:102.74,iron:4,sugars:5.2,saturatedFat:2.2914,transFat:0.01428}),'2026-12-02');
  for(let i=0;i<2;i++){
   const profile = api.getSettings();
   assert.equal(profile.age, 23);
   assert.equal(profile.sex, 'male');
   const r=buildReport({entries:api.getLog('2026-12-02').entries,goals:api.getDashboard('2026-12-02').goals,profile});
   const row = key => r.rows.find(row => row.key === key);
   assert.equal(row('calories').status,'587.3 kcal remaining');
   assert.equal(row('protein').logged,'102.74 g');
   assert.equal(row('protein').status,'52.26 g remaining');
   assert.equal(row('saturatedFat').logged,'2.29 g');
   assert.equal(row('saturatedFat').target,'—');
   assert.equal(row('transFat').logged,'0.01 g');
   assert.equal(row('saturatedAndTransFat').target,'≤20.0 g');
   assert.equal(row('saturatedAndTransFat').status,'17.69 g remaining');
   assert.equal(row('sugars').status,'94.8 g remaining');
   assert.equal(row('iron').logged,'4.0%');
   assert.equal(row('iron').target,'44.44%');
   assert.equal(row('iron').status,'40.44 percentage points remaining');
   api.closeDatabase();api.openDatabase(dir);
  }
 }finally{api.closeDatabase();assert.equal(path.dirname(dir),path.resolve(tmpdir()));assert.ok(path.basename(dir).startsWith('calo-report-regression-'));rmSync(dir,{recursive:true,force:true});}
});
test('documented DV and absolute amounts survive create, import, scaling, logging, edits and recovery',()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'calo-context-test-'));
 try{
  const db=api.openDatabase(dir);
  const input=food({iron:4,vitaminC:0},{iron:{dailyValue:18,unit:'mg',provenance:'Verified test label, 100 g, iron DV 18 mg'},vitaminC:{absolute:0,unit:'mg',provenance:'Verified test label'}});
  const saved=api.createFood(input);api.logFood(saved.id,200,'2026-12-02');
  let log=api.getLog('2026-12-02').entries[0];
  assert.equal(log.nutrientContext.iron.dailyValue,18);
  assert.equal(log.nutrientContext.iron.original.labelPercent,4);
  const r=buildReport({entries:[log],goals:{},profile:{age:23,sex:'male'}});
  assert.equal(r.rows.find(r=>r.key==='iron').logged,'8.0%');
  assert.equal(r.rows.find(r=>r.key==='vitaminC').logged,'0.0%');
  const {nutrientContext,...without}=saved;
  api.updateFood(saved.id,without);assert.ok(api.getFood(saved.id).nutrientContext);
  assert.ok(matchingContext(log,[api.getFood(saved.id)]));
  assert.equal(matchingContext({...log,nutrients:{...log.nutrients,iron:9}},[api.getFood(saved.id)]),null);
  db.prepare("UPDATE food_log SET nutrient_context_json='{}'").run();
  api.closeDatabase();api.openDatabase(dir);
  assert.ok(api.getLog('2026-12-02').entries[0].nutrientContext);
  const csv=path.join(dir,'test.csv');
  const quote=v=>'"'+String(v).replaceAll('"','""')+'"';
  writeFileSync(csv,'source,external_key,brand,market,item_name,serving_size,serving_unit,iron_pct_dv,nutrient_context_json\n'+['test','one','Test','CA','Verified fixture',100,'g',4,JSON.stringify(input.nutrientContext)].map(quote).join(','));
  assert.equal(readRestaurantFoods(csv)[0].nutrientContext.iron.dailyValue,18);
 }finally{api.closeDatabase();assert.equal(path.dirname(dir),path.resolve(tmpdir()));assert.ok(path.basename(dir).startsWith('calo-context-test-'));rmSync(dir,{recursive:true,force:true});}
});
