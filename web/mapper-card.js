// nina-mapper-card: the office map on her screen (nina-mapper). When Nina gives directions (her tool `directions`,
// web/cards.json's tools), the page comes up with the route: its steps as the office checked them, its walk drawn on
// each floor, and a QR code: her panel's guest session for an hour (POST /api/guest), whose page (phone.html) shows the
// same route on the visitor's phone. In her settings: what is published, and the map editor (mapper.html), a page
// apart from her screens where the staff draw the floors and save the directions to Nina.
await customElements.whenDefined("nina-whatsapp-card"); // nina-cards.js loaded: window.Nina is there
const { Base, api, stream } = window.Nina;
import { crop, draw, esc } from "./route-draw.js";
const PLUGIN = "mapper";
const EDITOR = new URL("./mapper.html#plan", import.meta.url).href;
const PHONE = new URL("./phone.html", import.meta.url).pathname; // /plugins/mapper/phone.html, on her panel
const call = (path, body) => api("/api/do", { action: "plugin_call", arg: JSON.stringify({ plugin: PLUGIN, path, body: body || {} }) });
const MAX_CLAIMS = 60 << 10; // her panel takes a grant of at most 64 KB

// the grant of a visitor's phone: the route's page and what it loads, nothing of her own, no voice, an hour
export function grant(route) {
  let r = crop(route);
  if (JSON.stringify(r).length > MAX_CLAIMS) r = { ...r, legs: [], floors: {} }; // the words alone
  const base = PHONE.slice(0, PHONE.lastIndexOf("/") + 1);
  return { scope: "mapper", landing: PHONE, paths: [base + "phone", base + "route-draw.js"], actions: [], voice: false, minutes: 60, claims: { route: r } };
}

class NinaMapperCard extends Base {
  get css() {
    return `
      .steps { margin: 6px 0 10px; padding-left: 1.4em; font-size: 1.15em; line-height: 1.45; }
      .floors { display: grid; gap: 10px; }
      .floors h4 { margin: 4px 0; font-weight: 500; opacity: .8; }
      canvas { width: 100%; display: block; border-radius: 6px; background: #fff; }
      .qr { display: flex; gap: 14px; align-items: center; margin-top: 10px; }
      .qr img { width: 160px; height: 160px; background: #fff; border-radius: 8px; padding: 6px; }
      .muted { opacity: .7; } .err { color: #f0a08a; }
      .settings p { margin: 6px 0; } .settings a { font-size: 1.05em; }`;
  }
  setConfig(c) {
    this.c = c || {};
    if (this.root) return;
    const el = this.frame(null, 0, "mdi:map-marker-path", "Office map", this.c.settings ? "directions Nina gives" : "the way, on your phone too");
    el.innerHTML = this.c.settings
      ? `<div class="settings"><p class="state muted">…</p><p><a href="${EDITOR}" target="_blank" rel="noopener">Open the map editor ↗</a></p>
         <p class="muted">Draw the floors, check the directions, then Save to Nina there. The map is kept in her Google Drive (folder Maps).</p></div>`
      : `<div class="route"><p class="muted none">Ask Nina the way to a room.</p><h3 class="to"></h3><ol class="steps"></ol><div class="floors"></div>
         <div class="qr" hidden><img alt="QR code: the route on your phone"><div><b>On your phone</b><div class="muted">Scan it to take these directions with you, for an hour.</div></div></div>
         <p class="msg muted"></p></div>`;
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
    });
    call(this.c.settings ? "/ui/map/state" : "/ui/route").catch(() => {});
  }
  state(s) {
    const p = this.root.querySelector(".state");
    p.classList.toggle("err", !!s.error);
    p.textContent = s.error ? s.error : `${s.site}: directions from ${s.from} to ${s.places} places (saved ${String(s.saved || "").slice(0, 16).replace("T", " ")}).`;
  }
  async show(route) {
    const q = (x) => this.root.querySelector(x);
    q(".none").hidden = true;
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
