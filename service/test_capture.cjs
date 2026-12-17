// The Python harness injects invented geometry. No cloud account or camera is involved.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    const errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    p.setDefaultTimeout(5000);
    await p.goto(process.env.MAPPER_TEST_BASE);
    await p.fill('#edNewSite','Test campus');await p.tap('#edStart button');
    await p.tap('#edBuildingAdd');await p.fill('#edNewBuilding','Garden offices');
    await p.fill('#edRange','-2:3');await p.tap('#edOK');
    await p.tap('#edCatalogMain [data-floor="2"]');
    assert(await p.isHidden('#edTools'));
    const chooser=p.waitForEvent('filechooser');
    await p.tap('#edScan');await (await chooser).setFiles(process.env.MAPPER_TEST_PICTURE);
    await p.fill('#edCode','wrong');await p.tap('#edOK');
    await p.waitForFunction(()=>document.querySelector('#edProgress').innerText.includes('staff code'));
    assert.equal(await p.inputValue('#edCode'),'');
    assert.match(await p.innerText('#edTrail'),/Garden offices/);
    await p.fill('#edCode','fixture.'.repeat(4));await p.tap('#edOK');
    await p.tap('#edDetails');await p.waitForSelector('#edPin0');
    assert.match(await p.innerText('#edInspect'),/2 spaces/);
    await p.fill('#edName','Garden level');await p.tap('#edApply');
    const dl=p.waitForEvent('download');await p.tap('#edSiteSave');
    const data=fs.readFileSync(await (await dl).path());
    assert(!data.includes('fixture.')&&!data.includes('data:image'));
    const project=JSON.parse(data);
    assert.equal(project.buildings[0].levels.length,6);
    assert(project.buildings[0].zones.some(z=>z.name==='Garden level'));
    await p.tap('[data-crumb="0"]');
    await p.setInputFiles('#edSiteFile',{name:'site.json',mimeType:'application/json',buffer:data});
    await p.tap('#edCatalogMain [data-building="0"]');await p.tap('#edCatalogMain [data-floor="2"]');
    await p.tap('#edEdit');await p.tap('#edDetails');await p.waitForSelector('#edReload0');
    assert.equal(await p.inputValue('#edName'),'Garden level');
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log('Editor-only mobile host, camera input, failure recovery, correction, download and reopen passed.');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
