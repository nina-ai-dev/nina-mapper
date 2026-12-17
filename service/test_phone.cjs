const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const kiosk=await browser.newPage({viewport:{width:1060,height:1040}});
    const errors=[];
    kiosk.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    kiosk.setDefaultTimeout(5000);
    await kiosk.goto(process.env.MAPPER_TEST_BASE);
    await kiosk.selectOption('#target',{index:1});
    await kiosk.click('#makeQr');
    const link=kiosk.locator('#phoneLink');
    await link.waitFor({state:'visible'});
    const url=await link.getAttribute('href');
    assert(await kiosk.locator('#phoneQR').evaluate(img=>img.naturalWidth>100));
    const phone=await browser.newPage({viewport:{width:390,height:844}});
    phone.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    phone.setDefaultTimeout(5000);
    await phone.addInitScript(()=>{window.DeviceMotionEvent=class {static requestPermission(){return 'granted';}};});
    await phone.goto(url);
    await phone.locator('#trip').waitFor();
    assert(!phone.url().includes('#'));
    assert.match(await phone.innerText('#destination'),/Cedar/);
    await phone.click('#motion');
    await phone.evaluate(()=>{
      for(let t=0;t<3500;t+=20){
        const e=new Event('devicemotion');
        Object.defineProperty(e,'timeStamp',{value:t});
        e.accelerationIncludingGravity={x:0,y:0,z:9.81+(t<500?0:2*Math.sin(2*Math.PI*t/500))};
        e.rotationRate={alpha:t<1000?90:0};window.dispatchEvent(e);
      }
    });
    assert.match(await phone.innerText('#counter'),/6 steps/);
    assert.match(await phone.innerText('#status'),/left/);
    assert.match(await phone.innerText('#landmark'),/Reception/);
    if(process.env.PHONE_PREVIEW)await phone.screenshot({path:process.env.PHONE_PREVIEW,fullPage:true});
    for(const text of ['Blue clock','East lift','Green landing','Cedar']){
      await phone.click('#next');
      await phone.waitForFunction(t=>document.querySelector('#landmark').textContent===t,text);
    }
    assert.match(await phone.innerText('#location'),/L1/);
    assert(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await phone.click('#back');
    await phone.evaluate(()=>{window.DeviceMotionEvent.requestPermission=()=> 'denied';});
    await phone.click('#motion');
    assert.match(await phone.innerText('#status'),/unavailable/);
    await phone.goto(url.slice(0,url.indexOf('#'))+'#incorrect');
    await phone.reload();
    assert(await phone.isHidden('#trip'));
    await kiosk.selectOption('#target',{index:0});
    assert(await link.isHidden());
    await kiosk.click('#plan');await kiosk.click('#edSingle');
    await kiosk.setInputFiles('#pPicture',process.env.MAPPER_TEST_PICTURE);
    await kiosk.click('#pGemini summary');
    await kiosk.fill('#pAccess','fixture.'.repeat(4));
    await kiosk.click('#pSend');
    await kiosk.waitForFunction(()=>document.querySelector('#pResult').innerText.includes('2 spaces'));
    assert.equal(await kiosk.inputValue('#pAccess'),'');
    assert.match(await kiosk.innerText('#pList'),/Cedar/);
    await kiosk.route('**/mapper-api/routes',r=>r.fulfill({json:{routes:{},demo:false}}));
    await kiosk.reload();
    await kiosk.waitForFunction(()=>document.querySelector('#title').textContent==='No current route');
    assert(await kiosk.isHidden('#makeQr'));
    await kiosk.click('#staff');
    await kiosk.click('#visitor');
    assert(await kiosk.isHidden('#classic section:first-child'));
    assert.deepEqual(errors,[]);
    console.log("Browser QR handoff, phone steps, turns, floor change, denied permission and in-card extraction passed.");
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
