// Gemini signed in: the browser's compileFloor gives the host's floors (walk/testdata/gemini-parity.json, made by
// gemini_fixture.py from evacuation/convert.py), Gemini's chat answers are read as the host reads its own, and the
// editor's photo dialog turns a pasted answer into a level. Invented data only; nothing is sent anywhere.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const codex=fs.readFileSync(__dirname+'/prompt.txt','utf8').trim();
const src=fs.readFileSync(__dirname+'/gemini.js','utf8').replace('{{codex-prompt}}',JSON.stringify(codex));
const m={exports:{}};new Function('module','navigator','localStorage',src)(m,{},{});
const G=m.exports;

// the host's floors, cell for cell, label for label, topology and network alike (its provenance's hashes apart)
for(const c of JSON.parse(fs.readFileSync(__dirname+'/testdata/gemini-parity.json','utf8'))){
  const d=G.compileFloor(structuredClone(c.response));
  assert.equal(typeof d.evacuation.provenance.root,'string');
  delete d.evacuation.provenance;
  assert.deepEqual(d,c.floor,c.name+': the browser\'s floor is the host\'s');
}
const mock=JSON.parse(fs.readFileSync(__dirname+'/testdata/gemini-parity.json','utf8'))[0].response.raw;

// the prompt: Codex's floor reference (walk/prompt.txt) word for word, then the notes it asks for
assert(G.PROMPT.startsWith(codex+'\n\nMy notes: '));
assert(G.PROMPT.includes('Use 0.5 metres per cell.'));
// its answer: a nina.plan/1 reference (the prompt's own example), fenced among words; v2's observation still read
const example=JSON.parse(codex.match(/\{"format":"nina.plan\/1".*\}/)[0]);
const plan='Here it is:\n```json\n'+JSON.stringify({...example,state:'reviewed'})+'\n```';
assert.deepEqual(G.read(plan),{plan:example},'a reference, kept unreviewed');
assert.deepEqual(G.read(JSON.stringify(mock)),{observation:mock});

// Gemini's chat answers: a fenced block among words, keys it left out, keys it added
const said='Here is the JSON:\n```json\n'+JSON.stringify(mock,null,2)+'\n```\nLet me know.';
assert.deepEqual(G.answer(said),mock);
const {exits,assembly,signs,uncertain,...some}=mock;
const filled=G.answer(JSON.stringify({...some,extra:1}));
assert.deepEqual([filled.exits,filled.assembly,filled.signs,filled.uncertain,'extra' in filled],[[],[],[],[],false]);
assert.deepEqual(G.answer(JSON.stringify({raw:mock})),mock);
for(const [bad,why] of [['no json here',/No JSON/],['{"storey": "G", "spaces": [}',/not valid JSON/],
  [JSON.stringify({...mock,spaces:[{kind:'room',name:'A',box:[500,0,100,700]}]}),/reversed box/],
  [JSON.stringify({...mock,spaces:[{kind:'office',name:'A',box:[0,0,1,1]}]}),/invalid space/],
  [JSON.stringify({...mock,exits:[[2000,1]]}),/normalized/]])
  assert.throws(()=>G.answer(bad),why);
assert(G.gemOK('https://gemini.google.com/gem/abc-123_X'));
assert(!G.gemOK('https://evil.example/gem/abc')&&!G.gemOK('javascript:alert(1)')&&!G.gemOK('https://gemini.google.com/app'));

// the editor: a photo, Gemini signed in by default, its answer pasted: a level of the host's grid
let playwright;
try{playwright=require('playwright')}catch{console.log('Gemini signed in: the host\'s floors in the browser and its answers read; no Playwright here, the editor\'s dialog not tried');process.exit(0)}
(async()=>{
  const {chromium}=playwright;
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const ctx=await browser.newContext({viewport:{width:1440,height:920},permissions:['clipboard-read','clipboard-write']});
    const p=await ctx.newPage(),errors=[];
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    p.on('dialog',d=>d.accept());
    p.setDefaultTimeout(4500);
    await p.goto(pathToFileURL(__dirname+'/../web/mapper.html').href+'#editor');
    await p.click('#edOK');await p.click('#edEdit');
    await p.evaluate(()=>{window.opened=[];window.open=(u)=>{window.opened.push(u);return null}});
    const png=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=1000;c.height=650;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,1000,650);g.strokeRect(20,20,960,610);return c.toDataURL().split(',')[1]});
    const chooser=p.waitForEvent('filechooser');await p.click('#edPhoto');
    await (await chooser).setFiles({name:'plan.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    assert.equal(await p.inputValue('#edMethod'),'gemini');
    assert.equal(await p.isVisible('#edLocal'),false,'the local trace note only under its method');
    assert.ok((await p.locator('#edGemAnswer').boundingBox()).width>300,'the answer box spans the dialog');
    await p.selectOption('#edMethod','local');assert.equal(await p.isVisible('#edLocal'),true);await p.selectOption('#edMethod','gemini');
    assert(await p.isVisible('#edGemGo'));
    // ChatGPT first; Gemini chosen, and kept for the next photo
    assert.equal(await p.inputValue('#edChat'),'chatgpt');
    assert.equal((await p.innerText('#edGemGo')).trim(),'1. Copy picture · open ChatGPT');
    await p.click('#edGemGo');
    await p.waitForFunction(()=>window.opened.length===1);
    await p.selectOption('#edChat','gemini');
    assert.equal((await p.innerText('#edGemGo')).trim(),'1. Copy picture · open Gemini');
    await p.click('#edGemGo');
    await p.waitForFunction(()=>window.opened.length===2);
    assert.deepEqual(await p.evaluate(()=>window.opened),['https://chatgpt.com/','https://gemini.google.com/app']);
    assert.equal(await p.evaluate(()=>localStorage.getItem('mapper.chat')),'gemini');
    assert(await p.evaluate(async()=>{const [it]=await navigator.clipboard.read();return it.types.includes('image/png')}),'the picture on the clipboard');
    await p.click('#edGemPrompt');
    await p.waitForFunction(()=>/Prompt copied/.test(document.querySelector('.edGemSay').textContent));
    assert((await p.evaluate(()=>navigator.clipboard.readText())).startsWith('Convert my floor-plan photo into a draft for Nina Mapper.'));
    await p.fill('#edGemAnswer','nothing useful');await p.click('#edOK');
    await p.waitForFunction(()=>/No JSON/.test(document.querySelector('#edProgress').textContent+document.querySelector('#edFields').textContent+document.querySelector('#edDialog')?.textContent));
    await p.fill('#edGemAnswer',said);await p.click('#edOK');
    await p.waitForFunction(()=>/Converted from the answer/.test(document.querySelector('#edTip').innerText));
    // Codex's reference: compiled by walk/reference.js; one past its limits refused with its words
    await p.evaluate(()=>document.querySelector('#edTip').textContent='');
    const chooserR=p.waitForEvent('filechooser');await p.click('#edPhoto');
    await (await chooserR).setFiles({name:'plan.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await p.waitForSelector('#edGemAnswer');
    await p.fill('#edGemAnswer',JSON.stringify({...example,cols:200}));await p.click('#edOK');
    await p.waitForFunction(()=>/Grid limits/.test(document.querySelector('#edProgress').textContent+document.querySelector('#edFields').textContent));
    await p.fill('#edGemAnswer',plan);await p.click('#edOK');
    await p.waitForFunction(()=>/Converted from the answer/.test(document.querySelector('#edTip').innerText));
    assert(!/left closed/.test(await p.innerText('#edTip')));
    // a door not on a shared wall: left closed and named, the rest converted
    const chooserD=p.waitForEvent('filechooser');await p.click('#edPhoto');
    await (await chooserD).setFiles({name:'plan.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await p.waitForSelector('#edGemAnswer');
    await p.fill('#edGemAnswer',JSON.stringify({...example,openings:[[3,3,3,3],...example.openings]}));await p.click('#edOK');
    await p.waitForFunction(()=>/1 door left closed, not on a shared wall \(number 1\)/.test(document.querySelector('#edTip').innerText));
    assert(!/left out/.test(await p.innerText('#edTip')));
    // a box over one before it: left out and named, the rest converted
    const chooserO=p.waitForEvent('filechooser');await p.click('#edPhoto');
    await (await chooserO).setFiles({name:'plan.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await p.waitForSelector('#edGemAnswer');
    await p.fill('#edGemAnswer',JSON.stringify({...example,spaces:[...example.spaces,{...example.spaces[0],label:'Ghost'}]}));await p.click('#edOK');
    await p.waitForFunction(()=>/1 room left out, over another \(Ghost\): draw it in/.test(document.querySelector('#edTip').innerText));
    assert(!/left closed/.test(await p.innerText('#edTip')),'the doors of the rooms kept stay open');
    // a Gem: one paste; its address kept, a wrong one refused
    const chooser2=p.waitForEvent('filechooser');await p.click('#edPhoto');
    await (await chooser2).setFiles({name:'plan.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await p.waitForSelector('#edGem details');await p.evaluate(()=>document.querySelector('#edGem details').open=true);
    await p.fill('#edGemUrl','https://example.org/gem/x');await p.fill('#edGemAnswer',said);await p.click('#edOK');
    await p.waitForFunction(()=>/gemini.google.com\/gem/.test(document.querySelector('#edProgress').textContent));
    await p.fill('#edGemUrl','https://gemini.google.com/gem/floor-tracer');await p.click('#edOK');
    await p.waitForFunction(()=>localStorage.getItem('mapper.gem')==='https://gemini.google.com/gem/floor-tracer');
    const chooser3=p.waitForEvent('filechooser');await p.click('#edPhoto');
    await (await chooser3).setFiles({name:'plan.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await p.waitForSelector('#edGemGo');
    assert.equal(await p.locator('#edGemPrompt').count(),0,'with a Gem, no prompt to paste');
    await p.click('#edGemGo');
    await p.waitForFunction(()=>window.opened.length===3);
    assert.equal(await p.evaluate(()=>window.opened[2]),'https://gemini.google.com/gem/floor-tracer');
    assert.deepEqual(errors,[]);
    console.log('Gemini signed in: the host\'s floors in the browser, its answers read, the editor\'s dialog passed');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
