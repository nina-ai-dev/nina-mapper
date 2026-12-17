const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const E=require('./level.js'),{Site}=require('./catalog.js')(E);
const {project,unproject}=require('./site-map.js');

for(const z of [2,17,19])for(const point of [{lat:45.7,lon:21.2},{lat:-75.5,lon:-166.2}]){
  const ll=unproject(project(point,z),z);
  for(const key of ['lat','lon'])assert(Math.abs(ll[key]-point[key])<1e-8);
}
const site=new Site('Campus');
site.create('A','-2:3');site.create('B','0:1');
assert(!Site.read(site.file()).geography);
site.locate('Example',{lat:45,lon:-12});
site.place(0,{lat:45.002,lon:-12});
site.place(1,{lat:45.003,lon:-12.001});
site.locate('Elsewhere',{lat:45.002,lon:-12.001});
assert.equal(site.geography.markers.length,2);
assert.throws(()=>site.place(0,{lat:95,lon:-12}));
site.place(0,{lat:45.004,lon:-12.001});
const data=site.file();
data.buildings.reverse();
const loaded=Site.read(data);
assert.equal(loaded.marker(1).lat,45.004);
assert.equal(loaded.marker(0).lat,45.003);
loaded.place(0,null);assert.equal(loaded.geography.markers.length,1);
data.geography.markers[1].building='missing';assert.throws(()=>Site.read(data));
console.log('Projection, marker identity, movement, deletion and validation passed.');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true,isMobile:true});
    const errors=[],queries=[];
    p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
    p.setDefaultTimeout(4500);
    const html=pathToFileURL(__dirname+'/../web/mapper.html').href;
    await p.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin==='http://mapper.test'){
        if(u.pathname==='/')return r.fulfill({path:__dirname+'/../web/mapper.html',contentType:'text/html'});
        return r.fulfill({status:404,body:''});
      }
      if(u.hostname==='photon.komoot.io'){
        queries.push(u.searchParams.get('q'));
        return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{features:['Garden','Gallery'].map(name=>({
          properties:{name,city:'Town'},geometry:{type:'Point',coordinates:[21.1,45.1]}
        }))}});
      }
      if(u.hostname==='tile.openstreetmap.org'){
        if(r.request().headers().referer!=='http://mapper.test/')errors.push('Missing origin referrer');
        return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'});
      }
      if(u.protocol==='file:')return r.continue();
      errors.push(u.hostname);return r.abort();
    });
    const add=async title=>{
      await p.tap('#edBuildingAdd');await p.fill('#edNewBuilding',title);
      await p.fill('#edRange','-2:3');await p.tap('#edOK');
    };
    const position=(x,y)=>p.locator('#smSurface').tap({position:{x,y}});
    const save=async()=>{
      const file=p.waitForEvent('download');await p.tap('#edSiteSave');
      return fs.readFileSync(await (await file).path());
    };
    await p.goto('http://mapper.test/#plan');
    await p.fill('#edNewSite','Private campus');await p.tap('#edStart button');
    await add('East');
    await p.tap('[data-crumb="0"]');
    await p.fill('#smAddress','Street, Town');assert.equal(queries.length,0);
    await p.tap('#smFind');await p.locator('#smResults button').first().tap();
    await p.waitForSelector('#smTiles img');
    await p.tap('#smPlace');await position(90,150);
    await add('West');await position(215,125);
    assert.equal(await p.locator('.smMarker').count(),2);
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.tap('#smPlace');await position(205,186);
    await p.tap('#smIn');await p.tap('#smOut');
    const blob=await save(),saved=JSON.parse(blob);
    assert.equal(saved.geography.markers.length,2);
    assert.equal(saved.geography.address,'Garden, Town');
    assert(!blob.includes('tile.openstreetmap.org'));
    await p.locator('.smMarker',{hasText:'West'}).tap();
    assert.match(await p.innerText('#edTrail'),/West/);
    await p.tap('#edCatalogMain [data-floor="2"]');
    assert.match(await p.innerText('#edTrail'),/Floor 0/);
    await p.tap('[data-crumb="0"]');
    await p.selectOption('#smBuilding','1');await p.tap('#smOpen');
    assert.match(await p.innerText('#edTrail'),/West/);
    await p.tap('[data-crumb="0"]');await p.tap('#smRemove');
    assert.equal(await p.locator('.smMarker').count(),1);
    assert.equal(await p.locator('#edCatalogMain .catRow').count(),2);
    await p.goto(html+'#plan');await p.waitForSelector('#edNewSite');
    await p.setInputFiles('#edSiteFile',{name:'site.json',mimeType:'application/json',buffer:blob});
    await p.waitForSelector('.smMarker');
    assert.equal(await p.locator('.smMarker').count(),2);
    assert.equal(await p.locator('#smTiles img').count(),0);
    await p.fill('#smAddress','45.8, 21.3');await p.tap('#smFind');
    await p.waitForFunction(()=>document.querySelector('#smMessage').textContent==='');
    assert.deepEqual(queries,['Street, Town']);assert.deepEqual(errors,[]);
    console.log('Address, public overlay, two markers, floor selection, save and offline reopen passed.');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
