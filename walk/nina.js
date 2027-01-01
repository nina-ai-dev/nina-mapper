// The editor and Nina (nina-mapper's plugin): when her panel serves this page (/plugins/mapper/mapper.html), the
// site page's "Nina" button opens the directions: from her place (where her screen stands) to every named place of a
// building, written by route.js, each a draft the staff check and may rewrite, then "Save to Nina": the site file and
// the directions kept in her Google Drive (the plugin's /ui/map/save/…), Nina's words from then on. "Open from
// Nina" takes them back. Her panel answers each call with her state; the plugin's answer comes on her stream.
function ninaLink(D) {
  const served = location.protocol.startsWith('http') && location.pathname.startsWith('/plugins/mapper/');
  const button = document.getElementById('edSiteNina');
  if (!served || !button || !window.ninaMapper) return;
  const M = window.ninaMapper, E = M.E;
  const waiting = {};
  let events = null, kept = {}; // kept: the directions last published, by route id
  function listen() {
    if (events) return;
    events = new EventSource('/api/events');
    events.addEventListener('ev', (m) => {
      const e = JSON.parse(m.data);
      if (e.ev !== 'plugin' || e.plugin !== 'mapper') return;
      const { ev, plugin, event, t, ...data } = e;
      waiting[event]?.(data);
    });
  }
  // ask: a call to the plugin, its answer the plugin's event of kind
  function ask(path, body, kind) {
    listen();
    return new Promise((done) => {
      const end = (r) => { clearTimeout(timer); if (waiting[kind] === end) delete waiting[kind]; done(r); };
      const timer = setTimeout(() => end({ error: 'Nina did not answer (is the mapper plugin on?)' }), 120000);
      waiting[kind] = end;
      fetch('/api/do', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'plugin_call', arg: JSON.stringify({ plugin: 'mapper', path, body: body ?? {} }) }) })
        .then((r) => r.json()).then((r) => { if (r?.error) end(r); }, (e) => end({ error: String(e) }));
    });
  }
  const remember = (doc) => { kept = {}; for (const r of doc?.routes || []) kept[r.id] = r; };

  const dlg = document.createElement('dialog');
  dlg.id = 'ninaDirections';
  dlg.innerHTML = `<style>
      #ninaDirections{width:min(860px,94vw);max-height:88vh;border:0;border-radius:10px;padding:16px 18px}
      #ninaDirections h3{margin:0 0 8px} #ninaDirections .row{display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin:6px 0}
      #ninaDirections{overflow:auto} #ninaDirections ol{padding-left:0;list-style:none;margin:8px 0;max-height:50vh;overflow:auto} #ninaDirections li{margin:10px 0;padding:8px;border-radius:8px;background:#f4f6f8}
      #ninaDirections li b{display:block;margin-bottom:4px} #ninaDirections textarea{width:100%;min-height:5.5em;font:inherit;box-sizing:border-box}
      #ninaDirections .changed{color:#b06000} #ninaDirections .msg{min-height:1.3em} #ninaDirections .err{color:#b4321f}
      #ninaDirections .none{opacity:.75}</style>
    <h3>Directions for Nina</h3>
    <p>From her place, the way to each named place, as Nina will say it. Check every one; rewrite what a visitor would not follow (one sentence per line).</p>
    <div class="row"><label>Building <select class="building"></select></label><label>Her screen stands at <select class="from"></select></label>
      <button class="make">Write the directions</button><button class="open">Open from Nina</button></div>
    <ol class="list"></ol><p class="none"></p>
    <div class="row"><button class="primary save" disabled>Save to Nina</button><button class="close">Close</button></div>
    <p class="msg" role="status"></p>`;
  document.body.append(dlg);
  const q = (s) => dlg.querySelector(s);
  const say = (t, err) => { q('.msg').textContent = t; q('.msg').classList.toggle('err', !!err); };
  let doc = null, fromName;

  function fill(fromName) {
    const site = M.site();
    const bs = site ? site.buildings.map((h, i) => [i, D.places(h.map).length, E.zone(h.map, 'building')?.name || h.map.zones.find((z) => z.class === 'building')?.name]) : [];
    q('.building').innerHTML = bs.map(([i, , n]) => `<option value="${i}">${n}</option>`).join('');
    const b = Math.max(0, M.building());
    if (bs.length) q('.building').value = String(b);
    from(fromName);
  }
  function from(name) {
    const site = M.site(), h = site?.buildings[Number(q('.building').value)];
    const ps = h ? D.places(h.map) : [];
    q('.from').innerHTML = ps.map((p) => `<option value="${p.id}">${p.name}</option>`).join('');
    const pick = ps.find((p) => p.name === name) || ps.find((p) => /reception|front desk|lobby/i.test(p.name)) || ps[0];
    if (pick) q('.from').value = pick.id;
  }
  q('.building').onchange = () => from();
  function make() {
    const site = M.site(), b = Number(q('.building').value), h = site?.buildings[b];
    if (!h || !q('.from').value) { say('Draw a building with named places first.', true); return; }
    doc = D.publish(site.name, h.map, b, q('.from').value, kept);
    const list = q('.list');
    list.replaceChildren();
    for (const r of doc.routes) {
      const li = document.createElement('li');
      li.innerHTML = `<b>${r.name} · ${r.floor} · ${r.step_free ? 'step-free' : 'by stairs'}${r.changed ? ' <span class="changed">(the map changed: a new draft; your words were for the old one)</span>' : ''}</b><textarea></textarea>`;
      li.querySelector('textarea').value = r.say.join('\n');
      li.querySelector('textarea').oninput = (e) => { r.say = e.target.value.split('\n').map((s) => s.trim()).filter(Boolean); };
      list.append(li);
    }
    const all = D.places(h.map).filter((p) => p.id !== q('.from').value).map((p) => p.name);
    const lost = all.filter((n) => !doc.routes.some((r) => r.name === n));
    q('.none').textContent = lost.length ? `No way found to: ${lost.join(', ')}. Check their doors, and the doors' directions.` : '';
    q('.save').disabled = !doc.routes.length;
    say(doc.routes.length ? `${doc.routes.length} directions from ${doc.from}.` : 'No directions: no named place can be reached.', !doc.routes.length);
  }
  q('.make').onclick = make;
  q('.open').onclick = async () => {
    say('Opening from Nina…');
    const r = await ask('/ui/map/open', {}, 'mapper_site');
    if (r.error) { say(r.error, true); return; }
    try { M.open(r.site); } catch (e) { say(e.message, true); return; }
    remember(r.routes);
    fill(r.routes?.from);
    say('Opened from her Drive. Write the directions to check them again.');
  };
  q('.save').onclick = async () => {
    if (!doc) return;
    if (doc.routes.some((r) => !r.say.length)) { say('Each direction needs its words.', true); return; }
    q('.save').disabled = true;
    say('Saving to Nina…');
    const s = await ask('/ui/map/save/site', M.site().file(), 'mapper_saved');
    if (s.error) { say(s.error, true); q('.save').disabled = false; return; }
    const r = await ask('/ui/map/save/routes', doc, 'mapper_saved');
    q('.save').disabled = false;
    if (r.error) { say(r.error, true); return; }
    remember(doc);
    M.saved();
    say(`Saved to Nina: ${r.places} places. She gives these directions now.`);
  };
  q('.close').onclick = () => dlg.close();
  button.hidden = false;
  button.textContent = 'Save to Nina…';
  button.classList.add('primary');
  const download = document.getElementById('edSiteSave');
  if (download) { download.classList.remove('primary'); download.textContent = 'Download ↓'; download.title = 'The site file, to keep or to send'; }
  button.onclick = () => { fill(doc?.from || fromName); dlg.showModal(); if (doc === null && M.site()) make(); };

  // her map editor (her card's "Edit the map"): the map she keeps, opened at once; the other tools of this page (the
  // walk survey, the visitor preview) are not hers, so they are not shown
  const style = document.createElement('style');
  style.textContent = 'body.ninaServed header nav{display:none}';
  document.head.append(style);
  document.body.classList.add('ninaServed');
  const status = (t) => { const el = document.getElementById('edSiteStatus'); if (el) el.textContent = t; };
  status('Opening the map Nina keeps…');
  ask('/ui/map/open', {}, 'mapper_site').then((r) => {
    if (r.error || !r.site) { status(/no map|not found|none/i.test(r.error || '') || !r.site ? 'Nina keeps no map yet: create it here, then Save to Nina.' : r.error); return; }
    try { M.open(r.site); } catch (e) { status(e.message); return; }
    remember(r.routes);
    fromName = r.routes?.from;
    status(`Nina's map, as she keeps it${r.routes?.saved ? ' (saved ' + String(r.routes.saved).slice(0, 16).replace('T', ' ') + ')' : ''}. Change what you need, then Save to Nina.`);
  });
}
ninaLink(Directions);
