// Requires Playwright and Chromium. Inject acceleration events, never real phone data.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    const errors = [];
    page.on('pageerror',err=>errors.push(err.message));
    await page.addInitScript(()=>{ window.DeviceMotionEvent = class { static requestPermission(){return 'granted';} }; });
    await page.goto(pathToFileURL(__dirname+'/../web/mapper.html').href);
    assert.equal(await page.locator('#stops button').count(),5);
    await page.locator('#stops button').last().click();
    assert.equal(await page.locator('.wm-agent').getAttribute('aria-label'),'Birch');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.click('#staff');
    await page.click('#sample');
    assert.equal(await page.inputValue('#steps'),'12');
    await page.click('#mark');
    await page.click('[data-turn="3"]');
    assert.equal(await page.inputValue('#heading'),'3');
    await page.click('[data-turn="1"]');
    assert.equal(await page.inputValue('#heading'),'1');
    await page.click('[data-turn="3"]');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.click('#motion');
    const feed = () => page.evaluate(()=>{
      for(let t=0;t<3500;t+=20){
        const evt=new Event('devicemotion');
        Object.defineProperty(evt,'timeStamp',{value:t});
        evt.accelerationIncludingGravity={x:0,y:0,z:9.81+(t<500?0:2*Math.sin(2*Math.PI*t/500))};
        window.dispatchEvent(evt);
      }
    });
    await feed();
    await page.click('#motion');
    await feed();
    assert.equal(await page.inputValue('#steps'),'6');
    await page.fill('#end','Survey test');
    await page.fill('#landmark','Green sign');
    await page.selectOption('#side','Left');
    await page.selectOption('#kind','Door');
    await page.click('#mark');
    const done=page.waitForEvent('download');
    await page.click('#save');
    const draft=JSON.parse(fs.readFileSync(await (await done).path()));
    assert.equal(draft.state,'unreviewed');
    assert.deepEqual(draft.legs.map(l=>[l.steps,l.heading,l.source]),[[12,'right','synthetic'],[6,'up','motion']]);
    await page.click('#undo');
    assert.equal(await page.locator('#log li').count(),2);
    await page.click('#visitor');
    assert(!(await page.locator('#map').innerText()).includes('Survey test'));
    await page.click('#staff');
    await page.click('#clear');
    assert(await page.isDisabled('#save'));
    const upload=async data=>page.setInputFiles('#upload',{name:'draft.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await upload({...draft,state:'approved'});
    await page.waitForFunction(()=>document.querySelector('#note').textContent.includes('Could not read'));
    assert(await page.isDisabled('#save'));
    await upload(draft);
    await page.waitForFunction(()=>document.querySelectorAll('#log li').length===3);
    await page.click('#advance');
    assert.match(await page.innerText('#facing'),/Turn left ↑ toward Survey test/);
    await page.click('#advance');
    assert.match(await page.innerText('#next'),/Green sign · Left/);
    assert.match(await page.innerText('#description'),/Door/);
    await page.evaluate(()=>{window.DeviceMotionEvent.requestPermission=()=> 'denied';});
    await page.click('#motion');
    assert.match(await page.innerText('#note'),/unavailable/);
    assert.deepEqual(errors,[]);
    console.log("Visitor, simulated motion, export, undo, isolation and denied permission passed.");
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
