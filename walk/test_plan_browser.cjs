const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const plan=require('../example/evacuation/plan.json');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const p=await browser.newPage({viewport:{width:1160,height:1040}});
    const errors=[];
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    p.setDefaultTimeout(4000);
    await p.goto(pathToFileURL(__dirname+'/../web/mapper.html').href+'#plan');
    await p.click('#edSingle');
    await p.click('#pDemo');
    assert.match(await p.innerText('#pReadout'),/19,4/);
    await p.click('#pSetup');
    await p.click('#pPaste summary');
    const paste=async data=>{await p.fill('#pJson',JSON.stringify(data));await p.click('#pUse');};
    await paste({...plan,openings:[[1,1,1,1]]});
    assert.match(await p.innerText('#pNote'),/shared wall/);
    await paste(plan);
    assert.equal(await p.locator('#floorMap .wm-cell').count(),51*20);
    assert.equal(await p.locator('#pList button').count(),11);
    assert.match(await p.innerText('#pHeading'),/0.5 m/);
    if(process.env.PLAN_PREVIEW)await p.screenshot({path:process.env.PLAN_PREVIEW,fullPage:true});
    await p.click('#pList button:nth-child(4)');
    await p.fill('#pPlace','Room 4');
    await p.fill('#pLandmark','Test cue');
    await p.click('#pApply');
    assert.match(await p.innerText('#pList'),/Room 4/);
    await p.fill('#pBuilding','Example');
    await p.fill('#pFloor','L1');
    await p.fill('#pScale','2');
    await p.click('#pWalk');
    await p.fill('#pSteps','2');
    await p.click('#pAdd');
    await p.fill('#pSteps','1');
    await p.fill('#pAngle','-82');
    await p.fill('#pLabel','End test');
    await p.click('#pAdd');
    assert.match(await p.innerText('#pReadout'),/15,11/);
    await p.click('#pKeep');
    await p.click('#pFiles');
    const downloaded=p.waitForEvent('download');
    await p.click('#pExport');
    const file=await (await downloaded).path();
    const saved=JSON.parse(fs.readFileSync(file));
    assert.equal(saved.building,'Example');assert.equal(saved.floor,'L1');
    assert.equal(saved.labels.at(-1).cue,'Test cue');
    assert.equal(saved.walks.length,1);
    p.on('dialog',dlg=>dlg.accept());
    await p.setInputFiles('#pImport',file);
    await p.waitForFunction(()=>document.querySelector('#pNote').innerText.includes('Draft loaded'));
    await p.setViewportSize({width:390,height:844});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.click('#visitor');
    assert(!(await p.innerText('body')).includes('End test'));
    await p.click('#plan');await p.click('#edSingle');
    await p.setViewportSize({width:1160,height:1040});
    // Exercise local calibration with an invented drawing, including a quarter turn.
    {
      const png=await p.evaluate(()=>{
        const c=document.createElement('canvas'),ctx=c.getContext('2d');
        c.width=400;c.height=640;
        ctx.fillStyle='white';ctx.fillRect(0,0,400,640);
        ctx.lineWidth=3;ctx.strokeRect(40,40,320,560);ctx.strokeRect(40,40,150,300);
        return c.toDataURL().split(',')[1];
      });
      await p.setInputFiles('#pPicture',{name:'lines.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
      await p.click('#pRotate');
      await p.locator('#pCanvas').scrollIntoViewIfNeeded();
      const tap=async(x,y)=>p.evaluate(([x,y])=>{
        const c=document.querySelector('#pCanvas'),b=c.getBoundingClientRect();
        c.dispatchEvent(new MouseEvent('click',{clientX:b.left+x/c.width*b.width,clientY:b.top+y/c.height*b.height}));
      },[x,y]);
      await p.click('#pCrop');await tap(20,20);await tap(620,380);
      await p.click('#pMeasure');await tap(40,40);await tap(240,40);
      await p.fill('#pMetres','5');
      await p.click('#pBuild');
      assert.match(await p.innerText('#pHeading'),/0.25 m/);
      assert(await p.locator('#floorMap .wall').count()>100);
      await p.click('#pPhoto');
      assert(await p.locator('#floorMap.comparing').isVisible());
    }
    assert.deepEqual(errors,[]);
    console.log('Floor card reference import, edit, matching, save, reopen, layout and isolation passed.');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
