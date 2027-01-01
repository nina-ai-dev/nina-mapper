// nina-mapper-card: the office map on her screen (nina-mapper). When Nina gives directions (her tool `directions`,
// web/cards.json's tools), the page comes up with the route: its steps as the office checked them, its walk drawn on
// each floor, and a QR code: her panel's guest session for an hour (POST /api/guest), whose page (phone.html) shows the
// same route on the visitor's phone. In her settings: what is published, and the map editor (mapper.html), a page
// apart from her screens where the staff draw the floors and save the directions to Nina.
await customElements.whenDefined("nina-whatsapp-card"); // nina-cards.js loaded: window.Nina is there
const { Base, api, stream } = window.Nina;
import { crop, draw, floor, esc } from "./route-draw.js";
const PLUGIN = "mapper";
const EDITOR = new URL("./mapper.html#plan", import.meta.url).href;
const buildingOf = (m) => m?.zones?.find((z) => z.class === "building")?.name || "";
const PHONE = new URL("./phone.html", import.meta.url).pathname; // /plugins/mapper/phone.html, on her panel
const call = (path, body) => api("/api/do", { action: "plugin_call", arg: JSON.stringify({ plugin: PLUGIN, path, body: body || {} }) });
const MAX_CLAIMS = 60 << 10; // her panel takes a grant of at most 64 KB

// the grant of a visitor's phone: the route's page and what it loads, nothing of her own, no voice, an hour
export function grant(route) {
  let r = crop(route);
  if (JSON.stringify(r).length > MAX_CLAIMS) r = { ...r, legs: [], floors: {} }; // the words alone
  const base = PHONE.slice(0, PHONE.lastIndexOf("/") + 1);
  return { scope: "mapper", landing: PHONE, paths: [base + "phone", base + "route-draw.js", base + "follow.js"], actions: [], voice: false, minutes: 60, claims: { route: r } };
}

class NinaMapperCard extends Base {
  get css() {
    return `
      [hidden] { display: none !important; } /* .qr's flex would show it empty */
      .steps { margin: 6px 0 10px; padding-left: 1.4em; font-size: 1.15em; line-height: 1.45; }
      .floors { display: grid; gap: 10px; }
      .floors h4 { margin: 4px 0; font-weight: 500; opacity: .8; }
      canvas { width: 100%; display: block; border-radius: 6px; background: #fff; }
      .qr { display: flex; gap: 14px; align-items: center; margin-top: 10px; }
      .qr img { width: 160px; height: 160px; background: #fff; border-radius: 8px; padding: 6px; }
      .muted { opacity: .7; } .err { color: #f0a08a; }
      .muted.err, .umsg.err { opacity: 1; }
      .settings p { margin: 6px 0; } .settings a { font-size: 1.05em; }
      .upload { display: grid; gap: 8px; margin: 10px 0; } .upload label { display: grid; gap: 4px; } .pick { display: grid; gap: 8px; }
      .upload .ok { color: #9fe0a8; }
      .plan { margin-top: 12px; } .plan p { margin: 6px 0; } .plan .places { font-size: 1.05em; line-height: 1.45; }
      .edit { display: inline-block; margin-top: 8px; font-size: 1.05em; } .first .edit { font-size: 1.2em; font-weight: 600; }`;
  }
  setConfig(c) {
    this.c = c || {};
    if (this.root) return;
    const el = this.frame(null, 0, "mdi:map-marker-path", "Office map", this.c.settings ? "directions Nina gives" : "the way, on your phone too");
    el.innerHTML = this.c.settings
      ? `<div class="settings"><p class="state muted">…</p>
         <div class="upload"><label class="file">Upload a map <input type="file" accept=".json,application/json"></label>
           <div class="pick" hidden><label>Building <select class="b"></select></label><label>She gives the way from <select class="from"></select></label></div>
           <button class="save" hidden>Save to Nina</button><p class="umsg muted"></p></div>
         <p class="muted">The map is the site file the map editor saves (Save site ↓). Nina adds its buildings to the ones she
           keeps (a building of the same name is replaced), writes the directions from the place you choose, and keeps both
           in her Google Drive (folder Maps). To add a floor to a building she has, download her map, add the floor in the
           editor (Open site file), save it and upload that.</p>
         <p><a href="${EDITOR}" target="_blank" rel="noopener">Open the map editor ↗</a> · <a href="#" class="down">Download the map she keeps</a></p></div>`
      : `<div class="route"><p class="muted none">Ask Nina the way to a room.</p><h3 class="to"></h3><ol class="steps"></ol><div class="floors"></div>
         <div class="qr" hidden><img alt="QR code: the route on your phone"><div><b>On your phone</b><div class="muted">Scan it to take these directions with you, for an hour.</div></div></div>
         <p class="msg muted"></p></div>
         <div class="plan"><p class="state muted">…</p><p class="places"></p><div class="floors plan-floors"></div>
         <a class="edit" href="${EDITOR}" target="_blank" rel="noopener">Open the map editor ↗</a></div>`;
  }
  getCardSize() { return this.c?.settings ? 3 : 8; }
  connectedCallback() {
    if (this.listening) return;
    this.listening = true;
    stream().addEventListener("ev", (m) => {
      const e = JSON.parse(m.data);
      if (e.ev !== "plugin" || e.plugin !== PLUGIN) return;
      const { ev, plugin, event, t, ...data } = e;
      if (event === "mapper_route" && !this.c.settings) this.show(data);
      if (event === "mapper_state" && this.c.settings) this.state(data);
      if (event === "mapper_plan" && !this.c.settings) this.plan(data);
      const w = this.waiting?.[event];
      if (w) { delete this.waiting[event]; w(data); }
    });
    if (this.c.settings) this.uploads();
    if (this.c.settings) call("/ui/map/state").catch(() => {});
    else { call("/ui/map/plan").catch(() => {}); call("/ui/route").catch(() => {}); }
  }
  // ask: a card call whose answer comes on her stream (her panel answers the call itself with her state)
  ask(path, body, kind, ms = 60000) {
    this.waiting ??= {};
    return new Promise((done) => {
      const t = setTimeout(() => { delete this.waiting[kind]; done({ error: "no answer from the plugin" }); }, ms);
      this.waiting[kind] = (d) => { clearTimeout(t); done(d); };
      call(path, body).catch((e) => { clearTimeout(t); delete this.waiting[kind]; done({ error: String(e.message || e) }); });
    });
  }
  // uploads: a map from the editor (its site file): the directions written here from the place chosen, then both
  // saved to her Drive through the plugin; a directions file (nina.routes/1) saved as it is
  uploads() {
    const q = (x) => this.root.querySelector(x), say = (t, cls = "muted") => { q(".umsg").className = "umsg " + cls; q(".umsg").textContent = t; };
    let site = null, routes = null, lib = null;
    const fillFrom = () => {
      const h = site.buildings[Number(q(".b").value)], ps = lib.D.places(h.map);
      q(".from").innerHTML = ps.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
      const pick = ps.find((p) => /reception|front desk|lobby|entrance/i.test(p.name)) || ps[0];
      if (pick) q(".from").value = pick.id;
      q(".save").disabled = !ps.length;
      if (!ps.length) say("This building has no named places: name its rooms in the map editor.", "err");
    };
    q(".b").onchange = fillFrom;
    q(".down").onclick = async (e) => {
      e.preventDefault();
      try {
        const now = await this.ask("/ui/map/open", {}, "mapper_site", 20000);
        if (!now?.site) throw Error(now?.error || "Nina has no map yet.");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([JSON.stringify(now.site)], { type: "application/json" }));
        a.download = (now.site.name || "office") + " (site).json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      } catch (err) { say(err.message, "err"); }
    };
    q("input[type=file]").onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = "";
      site = routes = null;
      q(".pick").hidden = q(".save").hidden = true;
      if (!f) return;
      try {
        if (f.size > 900 << 10) throw Error("This map is larger than Nina keeps (900 KB).");
        let j;
        try { j = JSON.parse(await f.text()); } catch { throw Error("This is not a JSON file."); }
        if (j?.format === "nina.routes/1") {
          routes = j;
          say(`Directions of ${j.site || "the office"} from ${j.from || "?"}: ${(j.routes || []).length}. Save them to Nina as they are.`);
        } else if (j?.format === "nina.site/1") {
          lib ??= await import("./directions.js");
          site = lib.C.Site.read(j);
          const bs = site.buildings.map((h, i) => [i, buildingOf(h.map) || "Building " + (i + 1)]);
          if (!bs.length) throw Error("This site has no buildings.");
          q(".b").innerHTML = bs.map(([i, n]) => `<option value="${i}">${esc(n)}</option>`).join("");
          q(".b").closest("label").hidden = bs.length < 2;
          q(".pick").hidden = false;
          say(`${site.name}: choose where her screen stands, then Save to Nina.`);
          fillFrom();
        } else throw Error("Not a map Nina takes: in the map editor, Save site ↓ gives the file to upload here.");
        q(".save").hidden = false;
      } catch (err) { say(err.message, "err"); }
    };
    q(".save").onclick = async () => {
      q(".save").disabled = true;
      try {
        let doc = routes, merged = "", mine = null;
        if (site) {
          const name = buildingOf(site.buildings[Number(q(".b").value)].map);
          const before = await this.ask("/ui/map/open", {}, "mapper_site", 20000); // the words the office edited, kept while their route is the same
          const kept = {};
          for (const r of before?.routes?.routes || []) kept[r.id] = r;
          say("Saving the map…");
          const s = await this.ask("/ui/map/save/site", site.file(), "mapper_saved", 30000);
          if (!s.done) throw Error(s.error || "the map was not saved");
          merged = s.other ? " It replaced the other site she had." : (s.kept || []).length ? ` Kept as they were: ${s.kept.join(", ")}.` : "";
          // the directions from the site as she keeps it now: her buildings and the upload's together
          const now = await this.ask("/ui/map/open", {}, "mapper_site", 20000);
          const whole = now?.site ? lib.C.Site.read(now.site) : site;
          const b = Math.max(0, whole.buildings.findIndex((h) => buildingOf(h.map) === name));
          mine = whole.buildings[b].map;
          doc = lib.D.publish(whole.name, mine, b, q(".from").value, kept);
          if (!doc.routes.length) throw Error("The map is saved, but no named place can be reached from there: check the doors in the map editor.");
        }
        say("Saving the directions…");
        const r = await this.ask("/ui/map/save/routes", doc, "mapper_saved");
        if (!r.done) throw Error(r.error || "the directions were not saved");
        const lost = mine ? lib.D.places(mine).filter((p) => p.id !== q(".from").value && !doc.routes.some((x) => x.name === p.name)).map((p) => p.name) : [];
        say(`Saved: ${doc.routes.length} directions from ${doc.from}. Ask Nina the way to a room.` + merged + (lost.length ? ` No way found to: ${lost.join(", ")}.` : ""), "ok");
        q(".pick").hidden = q(".save").hidden = true;
        call("/ui/map/state").catch(() => {});
      } catch (err) { say(err.message, "err"); }
      q(".save").disabled = false;
    };
  }
  state(s) {
    const p = this.root.querySelector(".state");
    p.classList.toggle("err", !!s.error);
    p.textContent = s.error ? s.error : `${s.site}: directions from ${s.from} to ${s.places} places (saved ${String(s.saved || "").slice(0, 16).replace("T", " ")}).`;
  }
  // plan: her page before anyone asks: no map yet, how to make one; else the places she knows and the floors
  plan(p) {
    const q = (x) => this.root.querySelector(x), box = q(".plan");
    box.classList.toggle("first", !!p.error);
    q(".plan .state").classList.toggle("err", !!p.error);
    q(".plan .state").textContent = p.error
      ? "No office map yet. Make it in the map editor (Save site ↓ gives its file), then upload that file in her Settings → Office map. Then ask Nina the way to a room."
      : `${p.site}: Nina gives the way from ${p.from}.`;
    q(".places").innerHTML = p.error ? "" : "Ask her the way to: " + (p.places || []).map((x) => `<b>${esc(x.name)}</b>`).join(", ") + ".";
    q(".edit").textContent = p.error ? "Open the map editor ↗" : "Edit the map ↗";
    const fl = q(".plan-floors");
    fl.replaceChildren();
    for (const f of Object.values(p.floors || {})) {
      if (!f?.rows?.length) continue;
      const h = document.createElement("h4"), cv = document.createElement("canvas");
      h.textContent = f.name || "";
      fl.append(h, cv);
      requestAnimationFrame(() => floor(cv, f));
    }
    fl.hidden = !!this.routed;
    q(".none").hidden = true; // the plan's own words say it
  }
  async show(route) {
    const q = (x) => this.root.querySelector(x);
    q(".none").hidden = true;
    this.routed = true; q(".plan-floors").hidden = true; // the route's own floors drawn above
    q(".to").textContent = `To ${route.to}` + (route.floor ? ` · ${route.floor}` : "") + (route.step_free ? " · step-free" : "");
    q(".steps").innerHTML = (route.say || []).map((s) => `<li>${esc(s)}</li>`).join("");
    const box = q(".floors");
    box.replaceChildren();
    (route.legs || []).forEach((leg, n) => {
      const h = document.createElement("h4"), cv = document.createElement("canvas");
      h.textContent = route.floors?.[leg.floor]?.name || "";
      box.append(h, cv);
      requestAnimationFrame(() => draw(cv, route, n));
    });
    q(".qr").hidden = true;
    q(".msg").textContent = "";
    const r = await api("/api/guest", grant(route)).catch((e) => ({ error: String(e) }));
    if (r?.qr) { q(".qr img").src = r.qr; q(".qr").hidden = false; }
    else q(".msg").textContent = "No QR code: her panel's guest sessions are off (her web settings: guests).";
  }
}
customElements.define("nina-mapper-card", NinaMapperCard);
