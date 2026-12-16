// Use the real kiosk Base and card loader contract. No running Nina or network required.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const web = path.resolve(__dirname, "../web");
const kiosk = path.resolve(__dirname, "../../nina-kiosk/ha-ui/www/nina");
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME});
  try {
    const page = await browser.newPage({viewport:{width:980,height:940}});
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    await page.route("**/*",route=>{
      const url = new URL(route.request().url());
      if (url.origin !== 'https://mapper.test') return route.abort();
      if (url.pathname === '/mapper-api/routes') return route.fulfill({status:404,body:''});
      if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:'<!DOCTYPE html><body></body>'});
      const plugin = url.pathname.startsWith('/plugins/mapper/');
      return route.fulfill({path:path.join(plugin?web:kiosk,url.pathname.replace(/^\/(plugins\/mapper|nina)\//,''))});
    });
    await page.goto("https://mapper.test/");
    await page.evaluate(async () => {
      await import('/nina/nina-cards.js');
      const c = await fetch('/plugins/mapper/cards.json').then(r=>r.json());
      for (const script of c.modules) await import('/plugins/mapper/'+script);
      for(const [id,[tag,config]] of Object.entries({full:c.pages[0].cards[0],compact:c.home[0],settings:c.settings[0]})){
        const card=document.createElement(tag);
        card.id=id;
        card.setConfig(config);
        document.body.append(card);
      }
    });
    const full = page.frameLocator('#full iframe');
    const settings = page.frameLocator('#settings iframe');
    const compact = page.frameLocator('#compact iframe');
    await full.locator('#stops button').first().waitFor({timeout:4000});
    assert.equal(await full.locator('.wm-ent').count(),6);
    await full.locator('#target').selectOption({index:1});
    await full.locator('#stops button').nth(3).click();
    assert.match(await full.locator('#level').innerText(),/L1/);
    assert.equal(await full.locator('.wm-ent').count(),3);
    await full.locator('#advance').click();
    assert.match(await full.locator('#description').innerText(),/8 seats/);
    await full.locator('#prev').click();
    assert.match(await full.locator('#facing').innerText(),/lift behind you/);
    assert(await settings.locator('#survey').isVisible());
    assert(await compact.locator('#map').isVisible());
    assert(!(await compact.locator('#survey').isVisible()));
    assert.deepEqual(errors,[]);
    if (process.env.PREVIEW) await page.locator('#full').screenshot({path:process.env.PREVIEW});
    console.log("Nina kiosk frame, home, page, settings, floor change and cues passed.");
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
