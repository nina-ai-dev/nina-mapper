// The editor, her card and the visitor's phone with Nina's panel faked: its static /plugins/mapper/ (web/), its
// /api/do plugin_call (the plugin's answers as events on /api/events, as hers are), its /api/guest. Chromium by
// Playwright, as the other browser checks.
const { chromium } = require('playwright');
const assert = require('node:assert/strict'), fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const E = require('./level.js');

// the site: the sample office with Cedar's door and a first floor reached by stairs or the lift (as fixture.cjs)
function siteFile() {
  const m = E.sample(), up = 1;
  E.paint(m, up, E.box([1, 1], [32, 19]), '|');
  E.space(m, up, E.box([22, 2], [27, 8]), 'Boardroom', 'room');
  E.space(m, up, E.box([2, 10], [31, 10]), 'Landing', 'hallway');
  E.gate(m, up, [26, 9]);
  for (const l of [0, up]) for (const p of [[29, 6], [29, 7], [29, 8]]) E.write(m, l, p, '.');
  E.gate(m, 0, [29, 9]); E.gate(m, up, [29, 9]);
  E.write(m, up, [29, 5], '<');
  E.write(m, 0, [4, 10], '.'); E.write(m, up, [4, 10], '.');
  E.link(m, { level: 0, at: [4, 10] }, { level: up, at: [4, 10] }, 'stair', 'West stairs', 'West stairs · 1', 8);
  E.gate(m, 0, [28, 11]);
  E.setSite(m, 'Garden offices');
  m.editor.floors.forEach((f, i) => Object.assign(f, { number: i, pending: false }));
  return { format: 'nina.site/1', name: 'Garden offices', buildings: [E.validate(m)] };
}

const WEB = path.join(__dirname, '..', 'web');
const QR = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
function panel() {
  const s = { kept: {}, clients: [], grants: [], calls: [] };
  const tell = (event, data) => { for (const c of s.clients) c.write(`event: ev\ndata: ${JSON.stringify({ ev: 'plugin', plugin: 'mapper', event, t: 1, ...data })}\n\n`); };
  s.tell = tell;
  s.server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      res.write(': hi\n\n');
      s.clients.push(res);
      req.on('close', () => { s.clients = s.clients.filter((c) => c !== res); });
      return;
    }
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const json = (o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (url.pathname === '/api/do' && req.method === 'POST') {
        const a = JSON.parse(body), c = JSON.parse(a.arg);
        s.calls.push(c.path);
        json({ floor: 'FREE' }); // her panel answers with her own state
        setTimeout(() => {
          if (c.path === '/ui/map/save/site') { // as the module merges: by building name (mapper.merge, tested in Go)
            const name = (m) => m.zones.find((z) => z.class === 'building').name, old = s.kept.site, r = { what: 'site', done: true, added: [], replaced: [], kept: [] };
            if (old && old.name === c.body.name) {
              const up = new Map(c.body.buildings.map((m) => [name(m), m]));
              const out = old.buildings.map((m) => up.has(name(m)) ? (r.replaced.push(name(m)), up.get(name(m))) : (r.kept.push(name(m)), m));
              for (const m of c.body.buildings) if (!old.buildings.some((o) => name(o) === name(m))) { out.push(m); r.added.push(name(m)); }
              s.kept.site = { ...c.body, buildings: out };
            } else { s.kept.site = c.body; r.added = c.body.buildings.map(name); r.other = !!old; }
            tell('mapper_saved', r);
          }
          if (c.path === '/ui/map/save/routes') { s.kept.routes = c.body; tell('mapper_saved', { what: 'routes', done: true, places: new Set(c.body.routes.map((r) => r.name)).size }); }
          if (c.path === '/ui/map/open') tell('mapper_site', s.kept.site ? { site: s.kept.site, routes: s.kept.routes } : { error: 'no office map saved to Nina yet' });
          if (c.path === '/ui/route' && s.route) tell('mapper_route', s.route);
          if (c.path === '/ui/map/state') tell('mapper_state', s.kept.routes ? { site: s.kept.routes.site, from: s.kept.routes.from, places: 1, saved: s.kept.routes.saved } : { error: 'the office map has no directions yet: upload the map in her Settings (Office map)' });
          if (c.path === '/ui/map/plan') tell('mapper_plan', s.kept.routes ? { site: s.kept.routes.site, from: s.kept.routes.from,
            places: [...new Set(s.kept.routes.routes.map((r) => r.name))].map((name) => ({ name })), floors: s.kept.routes.floors }
            : { error: 'the office map has no directions yet' });
        }, 20);
        return;
      }
      if (url.pathname === '/api/guest' && req.method === 'POST') { s.grants.push({ ...JSON.parse(body), expires: new Date(Date.now() + 3600e3).toISOString() }); return json({ ticket: 'T1', url: 'http://x/g/T1', qr: QR }); }
      if (url.pathname === '/api/guest') return json({ scope: 'mapper', claims: s.grants.at(-1)?.claims, expires: s.grants.at(-1)?.expires }); // the session's own end, as her panel's
      if (url.pathname === '/card.html') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end(`<!doctype html><body><script type="module">
          class Base extends HTMLElement { frame(_, __, icon, title) { this.root = this.attachShadow({ mode: 'open' }); const st = document.createElement('style'); st.textContent = this.css || ''; const d = document.createElement('div'); this.root.append(st, d); return d; } }
          const es = new EventSource('/api/events');
          window.Nina = { Base, stream: () => es, api: (p, b) => fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json()) };
          customElements.define('nina-whatsapp-card', class extends HTMLElement {});
          await import('/plugins/mapper/mapper-card.js');
          const c = document.createElement('nina-mapper-card'); c.setConfig(location.search === '?settings' ? { settings: true } : {}); document.body.append(c); window.card = c;
        </script></body>`);
      }
      const file = url.pathname.startsWith('/plugins/mapper/') && path.join(WEB, url.pathname.slice('/plugins/mapper/'.length));
      if (file && file.startsWith(WEB) && fs.existsSync(file)) {
        const type = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' }[path.extname(file)] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': type });
        return res.end(fs.readFileSync(file));
      }
      res.writeHead(404); res.end('no');
    });
  });
  return s;
}

(async () => {
  const s = panel();
  await new Promise((r) => s.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.server.address().port}`;
  const browser = await chromium.launch({ executablePath: process.env.CHROME });
  const tmp = fs.mkdtempSync(require('node:os').tmpdir() + '/mapper-nina-');
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    p.on('pageerror', (e) => { errors.push(e.message); console.error(e.message); });
    p.on('dialog', (d) => d.accept());
    p.setDefaultTimeout(6000);
    // the editor, served by her panel: the site opened, the directions written, one rewritten, saved to Nina
    await p.goto(base + '/plugins/mapper/mapper.html#plan');
    fs.writeFileSync(tmp + '/site.json', JSON.stringify(siteFile()));
    await p.setInputFiles('#edSiteFile', tmp + '/site.json');
    await p.waitForSelector('#edSiteNina:not([hidden])');
    await p.click('#edSiteNina');
    assert.equal(await p.inputValue('#ninaDirections .from'), await p.evaluate(() => [...document.querySelectorAll('#ninaDirections .from option')].find((o) => o.textContent === 'Reception').value));
    await p.click('#ninaDirections .make');
    const items = await p.locator('#ninaDirections .list li').count();
    assert.equal(items, 9, 'eight places, the Boardroom twice (stairs, step-free)');
    assert.match(await p.textContent('#ninaDirections .list'), /Boardroom · First floor · by stairs/);
    const first = p.locator('#ninaDirections .list li textarea').first();
    assert.equal(await first.inputValue(), 'From Reception, go out into the Gallery.\nTurn left along the Gallery about 9 m.\nTurn left into Studio.');
    await first.fill('Out of reception, turn left.\nStudio is the second door on your left, past the blue clock.');
    await p.click('#ninaDirections .save');
    await p.waitForFunction(() => /Saved to Nina: 8 places/.test(document.querySelector('#ninaDirections .msg').textContent));
    assert.equal(s.kept.site.format, 'nina.site/1');
    const studio = s.kept.routes.routes.find((r) => r.name === 'Studio');
    assert.deepEqual(studio.say, ['Out of reception, turn left.', 'Studio is the second door on your left, past the blue clock.']);
    assert.equal(studio.draft[0], 'From Reception, go out into the Gallery.');
    assert.equal(s.kept.routes.from, 'Reception');
    assert.equal(Object.keys(s.kept.routes.floors).length, 2);
    // another day: opened from Nina, written again: the office's words stay where the map did not change
    await p.reload();
    // her card's "Edit the map": the map she keeps opened by itself, the walk survey's tabs not shown
    await p.waitForFunction(() => /Nina's map, as she keeps it/.test(document.querySelector('#edSiteStatus').textContent));
    assert(await p.isHidden('header nav'));
    assert.match(await p.innerText('#edCatalogMain'), /Garden offices/); // the site she keeps, its building listed
    assert.equal((await p.textContent('#edSiteNina')).trim(), 'Save to Nina…');
    await p.click('#edSiteNina');
    await p.click('#ninaDirections .open');
    await p.waitForFunction(() => /Opened from her Drive/.test(document.querySelector('#ninaDirections .msg').textContent));
    await p.click('#ninaDirections .make');
    assert.equal(await p.locator('#ninaDirections .list li textarea').first().inputValue(), 'Out of reception, turn left.\nStudio is the second door on your left, past the blue clock.');
    assert.equal(await p.locator('#ninaDirections .changed').count(), 0);
    // opened as a file (no panel): no Nina button
    await p.goto('file://' + path.join(WEB, 'mapper.html') + '#plan');
    assert(await p.isHidden('#edSiteNina'));

    // her card before anyone asks: no map yet, the editor's link and what to do; then the places and the floors
    const c0 = await browser.newPage({ viewport: { width: 800, height: 1000 } });
    c0.on('pageerror', (e) => { errors.push(e.message); console.error(e.message); });
    const kept = s.kept.routes; s.kept.routes = undefined;
    await c0.goto(base + '/card.html');
    await c0.waitForFunction(() => /No office map yet/.test(window.card?.shadowRoot?.querySelector('.plan .state')?.textContent || ''));
    const empty = await c0.evaluate(() => { const r = card.shadowRoot; return { link: r.querySelector('.edit').textContent, href: r.querySelector('.edit').href, ask: r.querySelector('.none').hidden, canvases: r.querySelectorAll('canvas').length }; });
    assert.deepEqual([empty.link, empty.href.endsWith('/plugins/mapper/mapper.html#plan'), empty.ask, empty.canvases], ['Open the map editor ↗', true, true, 0]);
    await c0.screenshot({ path: path.join(tmp, 'card-nomap.png'), fullPage: true });
    s.kept.routes = kept;
    await c0.reload();
    await c0.waitForFunction(() => window.card?.shadowRoot?.querySelectorAll('.plan-floors canvas').length === 2);
    const planned = await c0.evaluate(() => { const r = card.shadowRoot; return { places: r.querySelector('.places').textContent, link: r.querySelector('.edit').textContent, ask: r.querySelector('.none').hidden }; });
    assert(/^Ask her the way to: .*Boardroom.*\.$/.test(planned.places), planned.places);
    assert.deepEqual([planned.link, planned.ask], ['Edit the map ↗', true]);
    assert(await c0.evaluate(() => getComputedStyle(card.shadowRoot.querySelector('.qr')).display === 'none'), 'no empty QR box before a route');
    await c0.screenshot({ path: path.join(tmp, 'card-plan.png'), fullPage: true });
    await c0.close();

    // her card: the route Nina gave, drawn, with a QR code for the phone
    s.route = { site: 'Garden offices', from: 'Reception', to: 'Boardroom', floor: 'First floor', step_free: true,
      ...(({ say, legs }) => ({ say, legs }))(s.kept.routes.routes.find((r) => r.name === 'Boardroom' && r.step_free)), floors: s.kept.routes.floors };
    const c = await browser.newPage({ viewport: { width: 800, height: 1000 } });
    c.on('pageerror', (e) => { errors.push(e.message); console.error(e.message); });
    await c.goto(base + '/card.html');
    await c.waitForFunction(() => window.card?.shadowRoot?.querySelector('.qr:not([hidden]) img'));
    const shown = await c.evaluate(() => ({ to: card.shadowRoot.querySelector('.to').textContent, steps: card.shadowRoot.querySelectorAll('.steps li').length, floors: card.shadowRoot.querySelectorAll('.route canvas').length, plan: card.shadowRoot.querySelector('.plan-floors').hidden }));
    assert.deepEqual(shown, { to: 'To Boardroom · First floor · step-free', steps: 7, floors: 2, plan: true });
    const g = s.grants.at(-1);
    assert.equal(g.landing, '/plugins/mapper/phone.html');
    assert.deepEqual(g.paths, ['/plugins/mapper/phone', '/plugins/mapper/route-draw.js', '/plugins/mapper/follow.js']);
    assert.deepEqual([g.actions, g.voice, g.minutes, g.scope], [[], false, 60, 'mapper']);
    assert(JSON.stringify(g).length < 60 << 10);
    assert(g.claims.route.floors[g.claims.route.legs[0].floor].rows.length < 21, 'each floor cropped to the walk');
    // her Settings: a map uploaded (the editor's site file): the directions written from Reception and both saved;
    // the office's edited words kept on a second upload; a directions file saved as it is; anything else refused
    const before = s.kept; s.kept = {};
    const st = await browser.newPage({ viewport: { width: 800, height: 900 } });
    st.on('pageerror', (e) => { errors.push(e.message); console.error(e.message); });
    await st.goto(base + '/card.html?settings');
    const file = (name, o) => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)) });
    const up = st.locator('nina-mapper-card input[type=file]');
    await st.waitForFunction(() => /upload the map/.test(window.card?.shadowRoot?.querySelector('.state')?.textContent || ''));
    await up.setInputFiles(file('notes.json', { hello: 1 }));
    await st.waitForFunction(() => /Save site/.test(card.shadowRoot.querySelector('.umsg').textContent));
    assert(await st.locator('nina-mapper-card .save').isHidden());
    await up.setInputFiles(file('nina-site.json', siteFile()));
    await st.waitForFunction(() => !card.shadowRoot.querySelector('.pick').hidden);
    assert.equal(await st.evaluate(() => card.shadowRoot.querySelector('.from').selectedOptions[0].textContent), 'Reception');
    assert(await st.locator('nina-mapper-card .b').isHidden(), 'one building: no building to choose');
    await st.screenshot({ path: path.join(tmp, 'settings-upload.png'), fullPage: true });
    await st.locator('nina-mapper-card .save').click();
    await st.waitForFunction(() => /^Saved: \d+ directions from Reception/.test(card.shadowRoot.querySelector('.umsg').textContent));
    assert.equal(s.kept.site.format, 'nina.site/1');
    assert.equal(s.kept.routes.format, 'nina.routes/1');
    assert.equal(s.kept.routes.from, 'Reception');
    assert(s.kept.routes.routes.some((r) => r.name === 'Boardroom' && r.step_free), 'the lift for a step-free way');
    await st.waitForFunction(() => /Garden offices: directions from Reception/.test(card.shadowRoot.querySelector('.state').textContent));
    await st.screenshot({ path: path.join(tmp, 'settings-saved.png'), fullPage: true });
    const edited = s.kept.routes.routes.find((x) => x.name === 'Studio');
    edited.say = ['Past the blue clock, the second door.'];
    // she keeps another building too (first in her site): the upload replaces its own and keeps hers; the directions
    // are written from the site as she keeps it, so their building is the merged one's index
    const annex = structuredClone(s.kept.site.buildings[0]);
    annex.zones.find((z) => z.class === 'building').name = 'Annex';
    s.kept.site.buildings.unshift(annex);
    await up.setInputFiles(file('nina-site.json', siteFile()));
    await st.waitForFunction(() => !card.shadowRoot.querySelector('.pick').hidden);
    await st.locator('nina-mapper-card .save').click();
    await st.waitForFunction(() => /^Saved:/.test(card.shadowRoot.querySelector('.umsg').textContent));
    assert.deepEqual(s.kept.routes.routes.find((r) => r.id === edited.id).say, ['Past the blue clock, the second door.'], 'the office\'s words kept');
    assert.match(await st.evaluate(() => card.shadowRoot.querySelector('.umsg').textContent), /Kept as they were: Annex\./);
    assert.equal(s.kept.site.buildings.length, 2);
    assert(Object.keys(s.kept.routes.floors).every((k) => k.startsWith('b1')), 'the directions in the merged site\'s building, its second');
    // her map downloaded, to extend it in the editor
    const [dl] = await Promise.all([st.waitForEvent('download'), st.locator('nina-mapper-card .down').click()]);
    assert.equal(dl.suggestedFilename(), 'Garden offices (site).json');
    assert.equal(JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).buildings.length, 2);
    const routesOnly = { ...s.kept.routes, from: 'Reception' };
    s.kept.routes = undefined;
    await up.setInputFiles(file('directions.json', routesOnly));
    await st.waitForFunction(() => /Save them to Nina as they are/.test(card.shadowRoot.querySelector('.umsg').textContent));
    await st.locator('nina-mapper-card .save').click();
    await st.waitForFunction(() => /^Saved:/.test(card.shadowRoot.querySelector('.umsg').textContent));
    assert.equal(s.kept.routes.routes.length, routesOnly.routes.length);
    await st.close();
    s.kept = before;

    // the visitor's phone, in the guest session
    const ph = await browser.newPage({ viewport: { width: 390, height: 844 } });
    ph.on('pageerror', (e) => { errors.push(e.message); console.error(e.message); });
    await ph.goto(base + '/plugins/mapper/phone.html');
    await ph.waitForSelector('#steps li');
    assert.equal(await ph.textContent('#to'), 'To Boardroom');
    assert.equal(await ph.locator('#steps li').count(), 7);
    assert.equal(await ph.locator('#floors canvas').count(), 2);
    // followed: started (no motion in a test browser: a walking pace), a turn tapped, the sentence and the map move on
    assert.equal(await ph.textContent('#steps li.now'), 'From Reception, go out into the Gallery.');
    assert(await ph.isHidden('#landing'));
    await ph.click('#start');
    await ph.click('#turns button[data-way="left"]');
    await ph.waitForFunction(() => /Turn left along the Gallery/.test(document.querySelector('#steps li.now')?.textContent || ''));
    const visit = await ph.evaluate(() => JSON.parse(localStorage.getItem('nina-mapper-visit')));
    assert.ok(visit.at.s > 0 && visit.at.leg === 0, 'where they got to, kept on the phone');
    await ph.reload(); // a reload keeps them where they were
    await ph.waitForSelector('#steps li.now');
    assert.match(await ph.textContent('#steps li.now'), /Turn left along the Gallery/);
    assert.equal(await ph.textContent('#start'), 'Go on walking');
    assert.ok(await ph.locator('#see button').count() > 0, 'what to look for on the way: the map\'s references');
    await ph.click('#start');
    const s0 = (await ph.evaluate(() => JSON.parse(localStorage.getItem('nina-mapper-visit')))).at.s;
    await ph.click('#see button:last-child'); // the farthest reference in sight: seen, the visitor is put there
    const s1 = (await ph.evaluate(() => JSON.parse(localStorage.getItem('nina-mapper-visit')))).at.s;
    assert.ok(s1 > s0 + 1, `a reference seen moves them on: ${s0} → ${s1}`);
    await ph.screenshot({ path: path.join(tmp, 'phone.png') });
    await c.screenshot({ path: path.join(tmp, 'card.png'), fullPage: true });
    assert.deepEqual(errors, []);
    console.log('Nina: directions written, rewritten, saved and opened again; her card, its QR grant and the phone passed. Shots: ' + tmp);
  } finally {
    await browser.close();
    s.server.close();
    for (const c of s.clients) c.destroy();
  }
})().catch((e) => { console.error(e); process.exit(1); });
