const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const p=await browser.newPage();
    p.setDefaultTimeout(5000);
    const picture=process.env.MAPPER_TEST_PICTURE;
    const posts=[];
    p.on('request',r=>{if(r.method()==='POST')posts.push(r)});
    await p.goto(process.env.MAPPER_TEST_BASE+'/#plan');
    await p.click('#edSingle');
    await p.setInputFiles('#pPicture',picture);
    await p.click('#pGemini summary');
    assert(await p.isHidden('#pAccess'));
    await p.click('#pSend');
    await p.waitForFunction(()=>document.querySelector('#pResult').innerText.includes('2 spaces'));
    await p.click('#plan');
    await p.fill('#edNewSite','Test campus');await p.click('#edStart button');
    await p.click('#edBuildingAdd');await p.fill('#edNewBuilding','A');await p.click('#edOK');
    await p.click('#edCatalogMain [data-floor="0"]');
    await p.setInputFiles('#edScanFile',picture);
    await p.waitForSelector('#edModel');
    assert.equal(await p.locator('#edCode').count(),0);
    await p.click('#edOK');
    await p.waitForSelector('#edPin0');
    assert.equal(posts.length,2);
    for(const r of posts){
      assert(!r.headers().authorization);
      assert.equal(r.headers()['x-mapper-local'],'1');
    }
    console.log('Both local conversion flows passed without entering or transmitting a code.');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
