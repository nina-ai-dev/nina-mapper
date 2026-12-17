// Sibling buildings can reuse numbers, IDs and scans. Only one floor changes.
const assert=require('node:assert/strict');
const E=require('./level.js'),C=require('./catalog.js')(E);
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');
const {chromium}=require('playwright');
const draft=require('../example/evacuation/floor.json');
const fixture=()=>E.fromFloor(draft);
assert.deepEqual(C.numbers('-2:3'),[-2,-1,0,1,2,3]);
assert.deepEqual(C.numbers('-2'),[-2]);
for(const range of ['','3:2','-33:34','1.5','2:3:4'])assert.throws(()=>C.numbers(range));
const s=new C.Site('Riverside');
s.create('East','-2:3');s.create('West','0');
assert.throws(()=>s.create('west','0'),/already/);
const [a,b]=s.buildings;
a.change(m=>E.replaceFloor(m,2,fixture()));
a.change(m=>E.replaceFloor(m,3,fixture()));
b.change(m=>E.replaceFloor(m,0,fixture()));
assert.equal(a.map.gates.length,2*b.map.gates.length);
const keep=structuredClone(a.map.levels[3]),other=structuredClone(b.map);
a.change(m=>C.addFloors(m,'-3'));
assert.throws(()=>a.change(m=>C.addFloors(m,'-3:1')));
a.change(m=>E.replaceFloor(m,2,fixture()));
assert.deepEqual(a.map.levels[3],keep);
assert.deepEqual(b.map,other);
assert.equal(a.map.gates.length,2*b.map.gates.length);
a.change(m=>E.link(m,{level:2,at:[0,0]},{level:3,at:[0,0]},'lift','Main','Main upper',20));
assert.throws(()=>a.change(m=>E.replaceFloor(m,3,fixture())),/links/);
const saved=JSON.parse(JSON.stringify(s.file()));
assert.deepEqual(C.Site.read(saved).file(),saved);
saved.buildings[0].editor.floors[1].number=-2;
assert.throws(()=>C.Site.read(saved));
console.log('Floor ranges, scoped replacement, link protection and site round trip passed.');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true,isMobile:true});
    const errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    p.setDefaultTimeout(4000);
    const url=process.env.MAPPER_CATALOG_URL||pathToFileURL(__dirname+'/../web/mapper.html').href+'#plan';
    const load=()=>p.goto(url);
    const fits=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const setFloor=async index=>{
      await p.click('#edCatalogMain [data-floor="'+index+'"]');
      await p.setInputFiles('#edScanFile',{name:'floor.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(draft))});
      await p.waitForSelector('#edTools');
      await fits();
    };
    const download=async()=>{
      const dl=p.waitForEvent('download');await p.click('#edSiteSave');
      return JSON.parse(fs.readFileSync(await (await dl).path()));
    };
    await load();
    await p.fill('#edNewSite','Riverside');await p.click('#edStart button');
    for(const name of ['East','West']){
      assert(await p.isHidden('#edActions')&&await p.isHidden('#edCanvas'));
      await p.click('#edBuildingAdd');await p.fill('#edNewBuilding',name);
      await p.fill('#edRange','-2:3');await p.click('#edOK');
      assert.equal(await p.locator('#edCatalogMain .catRow').count(),6);
      assert(await p.isHidden('#edActions'));
      await setFloor(2);
      assert.deepEqual(await p.locator('#edTrail button').allTextContents(),['Riverside',name,'Floor 0']);
      await p.click('#edDetails');await p.fill('#edName',name+' lobby');await p.click('#edApply');
      await p.click('[data-crumb="0"]');
    }
    await p.click('#edCatalogMain [data-building="0"]');
    await p.click('#edNumbers');await p.fill('#edRange','4');await p.click('#edOK');
    await setFloor(6);
    await p.click('#edTreeButton');assert(await p.isHidden('#edCanvas'));
    await p.click('#edTree [data-building="0"][data-floor="2"]');
    assert.match(await p.innerText('#edTrail'),/East lobby/);
    const data=await download();
    assert.deepEqual(data.buildings.map(m=>m.levels.length),[7,6]);
    assert.deepEqual(data.buildings.map(m=>m.editor.floors.filter(f=>!f.pending).length),[2,1]);
    await p.reload();await p.waitForSelector('#edNewSite');
    await p.setInputFiles('#edSiteFile',{name:'site.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await p.click('#edCatalogMain [data-building="1"]');
    await p.click('#edCatalogMain [data-floor="2"]');
    assert.match(await p.innerText('#edTrail'),/West lobby/);
    await p.setViewportSize({width:1150,height:820});
    await p.click('[data-crumb="0"]');assert(await p.isVisible('#edTree'));
    await fits();assert.deepEqual(errors,[]);
    console.log('Same-card navigation, scan import, two buildings, append, save and reopen passed.');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
