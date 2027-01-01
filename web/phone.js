// The visitor's phone: the route of the guest session's claims (her card's grant: mapper-card.js), its steps and its
// walk on each floor (route-draw.js), and the visitor followed along it (follow.js): where they are on the map, the
// step they are at, what to look for next. The session ends after an hour; the page says when.
//
// The page is the visitor's to keep for that hour: the route and where they got to are kept on the phone (its local
// storage), so a reload, a lost Wi-Fi or a locked screen does not lose them. Nothing is sent back.
//
// What moves them along: the phone's steps (devicemotion) and turns (deviceorientation) where the browser gives them
// (a page on https; on plain http, as her panel on the office network, phones give no sensors), else a walking pace;
// and the visitor's taps, always: a turn, a sign or room they see (the references the map names along the walk).
import { draw, you, esc } from "./route-draw.js";
import { Follower, stepCounter, turnDetector } from "./follow.js";
const $ = (id) => document.getElementById(id);
const KEEP = "nina-mapper-visit";
const PACE_MS = 600; // a step of a walking pace, when the phone gives no steps

async function claims() {
  const r = await fetch("/api/guest", { credentials: "same-origin" }).then((x) => (x.ok ? x.json() : null)).catch(() => undefined);
  let kept = null;
  try { kept = JSON.parse(localStorage.getItem(KEEP) || "null"); } catch {}
  const live = kept && kept.expires && new Date(kept.expires) > new Date();
  if (r?.scope === "mapper" && r.claims?.route) {
    const same = live && kept.expires === r.expires;
    return { route: r.claims.route, expires: r.expires, at: same ? kept.at : null };
  }
  if (r === undefined && live) return kept; // offline: the directions kept on the phone, until they end
  return null;
}

function keep(v) { try { localStorage.setItem(KEEP, JSON.stringify(v)); } catch {} }

// sentence: which of the route's sentences the visitor is at: the words follow the walk's straight runs leg by leg
// (route.js words), a lift's sentence between floors; words the office rewrote to another count: by how far along
function sentence(route, f) {
  const runs = f.legs.map((g) => g.corners.length + 1), n = route.say?.length || 0;
  const expected = runs.reduce((a, b) => a + b, 0) + (f.legs.length - 1);
  const w = f.where();
  if (n === expected || n === expected + 1) {
    let k = 0;
    for (let l = 0; l < w.leg; l++) k += runs[l] + 1;
    const g = f.g;
    k += g.corners.filter((c) => c.s <= w.s + 0.5).length;
    if (w.landing) k = Math.min(k + 1, n - 1);
    if (w.arrived) k = n - 1;
    return Math.min(k, n - 1);
  }
  const done = f.legs.slice(0, w.leg).reduce((a, g) => a + g.length, 0) + w.s, all = f.legs.reduce((a, g) => a + g.length, 0);
  return Math.min(n - 1, Math.floor((done / Math.max(1, all)) * n));
}

async function main() {
  const c = await claims();
  if (!c) {
    $("note").innerHTML = `<span class="err">These directions have ended. Ask Nina at reception again.</span>`;
    try { localStorage.removeItem(KEEP); } catch {}
    return;
  }
  const { route, expires } = c;
  document.title = `To ${route.to}`;
  $("to").textContent = `To ${route.to}`;
  const until = expires ? new Date(expires) : null;
  $("ends").textContent = [route.floor, route.step_free ? "step-free" : "", until ? `until ${until.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""].filter(Boolean).join(" · ");
  $("steps").innerHTML = (route.say || []).map((s) => `<li>${esc(s)}</li>`).join("");
  const box = $("floors");
  (route.legs || []).forEach((leg, n) => {
    const h = document.createElement("h2"), cv = document.createElement("canvas");
    h.textContent = route.floors?.[leg.floor]?.name || "";
    box.append(h, cv);
    draw(cv, route, n);
  });
  $("note").textContent = "From " + (route.from || "reception") + ". Follow the signs too; ask anyone on the way.";
  if (until) setTimeout(() => location.reload(), Math.max(1000, until - Date.now() + 1000));
  if (route.legs?.length && route.legs.every((l) => l.path?.length > 1)) follow(route, expires, c.at);
}

function follow(route, expires, at) {
  const f = new Follower(route);
  if (at) { while (f.leg < at.leg && f.nextLeg()); f.reset(at.s, 1); if (at.stride) f.lambda = { v: at.stride, sigma: 0.1 }; f.solveNow(); }
  if (at?.s > 0 || at?.leg > 0) $("start").textContent = "Go on walking";
  $("follow").hidden = false;
  let walking = false, pace = null, sensors = false;
  const steps = stepCounter(), turns = turnDetector();

  function show() {
    const w = f.where(), floor = route.floors?.[route.legs[w.leg].floor]?.name || "";
    you($("here"), route, w.leg, w.at);
    const k = sentence(route, f);
    [...$("steps").children].forEach((li, i) => { li.classList.toggle("now", i === k); li.classList.toggle("done", i < k); });
    $("next").textContent = w.arrived ? `You are at ${route.to}.` : w.landing ? "Take the lift or the stairs, as the directions say." :
      w.next ? `${w.next.in < 2.5 ? "Now" : "Next"}: turn ${w.next.turn}` + (w.ahead[0] ? ` · look for ${w.ahead[0].name}` : "") :
      route.legs[w.leg + 1] ? `Ahead, then up or down to ${route.floors?.[route.legs[w.leg + 1].floor]?.name || "the next floor"}` :
      `Ahead to ${route.to}` + (floor ? ` · ${floor}` : "");
    $("said").textContent = w.said;
    $("see").replaceChildren(...w.ahead.map((r) => {
      const b = document.createElement("button");
      b.textContent = `I see ${r.name}`;
      b.onclick = () => { f.see(r.name); show(); };
      return b;
    }));
    const next = route.legs[w.leg + 1];
    $("landing").hidden = !next || w.length - w.s > 6; // near the lift or the stairs, not before
    if (next) $("landing").textContent = `I am out on ${route.floors?.[next.floor]?.name || "the next floor"}`;
    keep({ route, expires, at: { leg: w.leg, s: w.s, stride: f.stride } });
    if (w.arrived) stop();
  }
  function stop() {
    walking = false; clearInterval(pace); pace = null;
    removeEventListener("devicemotion", onMotion); removeEventListener("deviceorientation", onTurn); removeEventListener("deviceorientationabsolute", onTurn);
    $("start").hidden = false; $("pause").hidden = true;
  }
  function onMotion(e) {
    const a = e.accelerationIncludingGravity;
    if (!a) return;
    sensors = true;
    if (steps(e.timeStamp, a.x, a.y, a.z)) { f.steps(1); show(); }
  }
  function onTurn(e) {
    const h = e.webkitCompassHeading ?? (Number.isFinite(e.alpha) ? 360 - e.alpha : NaN); // clockwise degrees
    const way = turns(e.timeStamp, h);
    if (way) { f.turn(way); show(); }
  }
  async function start() {
    walking = true; $("start").hidden = true; $("pause").hidden = false; $("turns").hidden = false;
    let granted = window.isSecureContext && "DeviceMotionEvent" in window;
    try {
      if (granted && typeof DeviceMotionEvent.requestPermission === "function") granted = (await DeviceMotionEvent.requestPermission()) === "granted";
      if (granted && typeof DeviceOrientationEvent?.requestPermission === "function") await DeviceOrientationEvent.requestPermission().catch(() => {});
    } catch { granted = false; }
    if (granted) {
      addEventListener("devicemotion", onMotion);
      addEventListener("ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation", onTurn);
    }
    // no steps from the phone within two seconds (none given, or a browser that gives none on http): a walking pace
    setTimeout(() => {
      if (!walking || sensors) return;
      pace = setInterval(() => { if (!document.hidden) { f.steps(1); show(); } }, PACE_MS);
      $("how").textContent = "Your phone gives this page no steps here, so it moves you at a walking pace: tap a turn or what you see to put yourself right; Pause when you stop.";
    }, 2000);
    $("how").textContent = granted ? "Your steps and turns move you on the map; tap what you see to put yourself right." : "";
    show();
  }
  $("start").onclick = start;
  $("pause").onclick = () => { stop(); $("start").textContent = "Go on walking"; };
  for (const b of $("turns").querySelectorAll("button")) b.onclick = () => { f.turn(b.dataset.way); show(); };
  $("landing").onclick = () => { f.nextLeg(); show(); };
  document.addEventListener("visibilitychange", () => { if (document.hidden && pace) { clearInterval(pace); pace = null; } else if (!document.hidden && walking && !sensors && !pace) pace = setInterval(() => { f.steps(1); show(); }, PACE_MS); });
  show();
}
main();
