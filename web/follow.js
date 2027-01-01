// follow: where a visitor is on the route Nina gave, from what their phone can tell and what they tap (web/phone.js).
//
// The visitor walks the route, so their place is one number per floor: how far along its walk they are (s, in cells
// of the map). What is known about it are factors of a small graph, solved together by least squares each time one
// comes (no filter's drift kept: an early mistake is corrected by a later reference):
//
//   start      s0 = 0                         the walk starts at the route's start (her screen)
//   steps      s(k+1) - s(k) = λ·n            n steps counted between two events; λ, the visitor's stride in cells,
//                                             is a variable too, learnt from the references (prior: 0.7 m a step)
//   turn       s(k) = a corner's s            a turn the phone felt (or the visitor tapped), matched to the next
//                                             corner of the walk turning the same way
//   reference  s(k) = a reference's s         "I see Building 5": a named sign or room of the map (the leg's refs)
//
// Every factor is linear in (s0…sK, λ), so one solve of the normal equations is exact; it stays small (a window of
// the last events, the first of them held by the solve before). A turn with no corner of its way ahead is not
// forced onto the walk: it is told ("that turn is not on the way") for the visitor to check.
//
// Nothing here reads a sensor: phone.js feeds steps, turns and taps (and tests feed synthetic ones).

export const STRIDE_M = 0.7; // a step's length, before the references say better

// geometry of one leg's path (cells): the length along it at each cell, and its corners with their turn
export function legGeometry(path) {
  const at = [0];
  for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const dir = (i) => Math.atan2(path[i + 1][1] - path[i][1], path[i + 1][0] - path[i][0]);
  const corners = [];
  for (let i = 1; i + 1 < path.length; i++) {
    let d = dir(i) - dir(i - 1);
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) > Math.PI / 4) corners.push({ i, s: at[i], turn: d > 0 ? "right" : "left" }); // screen y down: +angle is clockwise, a right turn
  }
  return { at, length: at.at(-1) || 0, corners };
}

// the point of the path at length s along it (between cells, interpolated)
export function pointAt(path, at, s) {
  if (s <= 0) return [...path[0]];
  for (let i = 1; i < path.length; i++) {
    if (at[i] >= s) {
      const f = (s - at[i - 1]) / Math.max(1e-9, at[i] - at[i - 1]);
      return [path[i - 1][0] + f * (path[i][0] - path[i - 1][0]), path[i - 1][1] + f * (path[i][1] - path[i - 1][1])];
    }
  }
  return [...path.at(-1)];
}

// solve: least squares over x = (s0…sK, λ) of factors [{a: {index: coef}, b, sigma}] (Σ a·x = b ± sigma)
export function solve(n, factors) {
  const N = n + 1, A = Array.from({ length: N }, () => new Float64Array(N)), y = new Float64Array(N);
  for (const f of factors) {
    const w = 1 / (f.sigma * f.sigma), ks = Object.keys(f.a).map(Number);
    for (const i of ks) {
      y[i] += w * f.a[i] * f.b;
      for (const j of ks) A[i][j] += w * f.a[i] * f.a[j];
    }
  }
  // Gauss–Jordan with partial pivoting (N stays under a hundred)
  for (let c = 0; c < N; c++) {
    let p = c;
    for (let r = c + 1; r < N; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) continue;
    [A[c], A[p]] = [A[p], A[c]]; [y[c], y[p]] = [y[p], y[c]];
    for (let r = 0; r < N; r++) {
      if (r === c || !A[r][c]) continue;
      const k = A[r][c] / A[c][c];
      for (let j = c; j < N; j++) A[r][j] -= k * A[c][j];
      y[r] -= k * y[c];
    }
  }
  return Array.from(y, (v, i) => (Math.abs(A[i][i]) < 1e-12 ? 0 : v / A[i][i]));
}

const WINDOW = 60; // events kept in one solve; older ones fold into the first's prior

// Follower: one route (the plugin's mapper_route, as her card's grant carries it), followed leg by leg.
export class Follower {
  constructor(route, { metresPerCell = 1 } = {}) {
    this.route = route;
    this.legs = (route.legs || []).map((l) => ({ ...l, ...legGeometry(l.path), refs: l.refs || [] }));
    this.stride0 = STRIDE_M / metresPerCell;
    this.leg = 0;
    this.reset();
  }
  reset(s = 0, sigma = 0.5) {
    this.events = [{ n: 0 }]; // event k: n steps since event k-1; its factor (turn, reference) if any
    this.prior = { s, sigma };
    // the stride learnt so far goes on (to the next floor, after a reference re-anchors): its prior, a little firmer
    const learnt = this.stride ?? this.lambda?.v ?? this.stride0;
    this.lambda = { v: learnt, sigma: this.lambda ? Math.max(0.05, Math.min(this.lambda.sigma, Math.abs(learnt - this.stride0) + 0.08)) : this.stride0 * 0.25 };
    this.pending = 0;
    this.used = new Set(); // corners already matched (their i)
    this.s = s;
    this.said = "";
  }
  get g() { return this.legs[this.leg]; }
  // the graph solved: the visitor's s now, and their stride
  solveNow() {
    const K = this.events.length, f = [];
    f.push({ a: { 0: 1 }, b: this.prior.s, sigma: this.prior.sigma });
    f.push({ a: { [K]: 1 }, b: this.lambda.v, sigma: this.lambda.sigma });
    for (let k = 1; k < K; k++) {
      const n = this.events[k].n;
      f.push({ a: { [k]: 1, [k - 1]: -1, [K]: -n }, b: 0, sigma: 0.3 + 0.25 * Math.sqrt(n) });
    }
    this.events.forEach((e, k) => { if (e.fix) f.push({ a: { [k]: 1 }, b: e.fix.s, sigma: e.fix.sigma }); });
    const x = solve(K, f);
    this.x = x;
    this.stride = x[K];
    const s = x[K - 1] + this.stride * this.pending;
    this.s = Math.max(0, Math.min(this.g.length, s));
    if (K > WINDOW) this.fold(x);
    return this.s;
  }
  // fold: the window's first half becomes the prior of what follows (its solved value, a little looser)
  fold(x) {
    const cut = Math.floor(this.events.length / 2);
    this.prior = { s: x[cut], sigma: 0.6 };
    this.lambda = { v: x[this.events.length], sigma: Math.max(0.04, this.lambda.sigma * 0.8) };
    this.events = [{ n: 0 }, ...this.events.slice(cut + 1)];
  }
  event(fix) {
    this.events.push({ n: this.pending, fix });
    this.pending = 0;
    return this.solveNow();
  }
  // steps: n more steps counted
  steps(n = 1) { this.pending += n; return this.solveNow(); }
  // turn: the visitor turned ("left" or "right"), felt by the phone or tapped: the next corner of that way, near
  // enough ahead of where they are thought to be, holds it; none: told, and only the steps count
  turn(way) {
    const s = this.solveNow(), reach = Math.max(6, 3 * this.stride * Math.sqrt(this.events.length));
    const c = this.g.corners.filter((c) => c.turn === way && !this.used.has(c.i) && c.s >= s - reach && c.s <= s + reach)
      .sort((a, b) => Math.abs(a.s - s) - Math.abs(b.s - s))[0];
    if (!c) { this.said = `That ${way} turn is not on the way: check the signs, or tap what you see.`; this.event(null); return false; }
    this.used.add(c.i);
    for (const d of this.g.corners) if (d.s < c.s) this.used.add(d.i); // the corners before it are behind
    this.said = "";
    this.event({ s: c.s, sigma: 1 });
    return true;
  }
  // see: the visitor sees a reference of this leg (its name): where it is on the walk holds them
  see(name) {
    const r = this.g.refs.find((x) => x.name === name);
    if (!r) return false;
    const s = this.g.at[r.i];
    for (const d of this.g.corners) if (d.s < s - 0.5) this.used.add(d.i);
    this.said = "";
    // the visitor's word wins over the counted steps: far from where the steps put them, the graph starts again at
    // the reference (its stride kept); near, it is one more factor and the stride learns from it
    if (Math.abs(this.solveNow() - s) > 4) { this.reset(s, 0.7); return true; }
    this.event({ s, sigma: 0.7 });
    return true;
  }
  // next leg: out of the lift or the stairs, on the next floor
  nextLeg() {
    if (this.leg + 1 >= this.legs.length) return false;
    this.leg++;
    this.reset(0, 0.5);
    return true;
  }
  // where: what the phone shows
  where() {
    const g = this.g, s = this.s;
    const p = pointAt(g.path, g.at, s);
    const ahead = g.refs.filter((r) => g.at[r.i] >= s - 2).slice(0, 4);
    const corner = g.corners.find((c) => c.s > s + 0.5 && !this.used.has(c.i));
    const left = g.length - s;
    return { leg: this.leg, s, length: g.length, at: p, stride: this.stride ?? this.stride0, ahead, said: this.said,
      next: corner ? { turn: corner.turn, in: corner.s - s } : null, arrived: this.leg === this.legs.length - 1 && left < 1.5,
      landing: this.leg < this.legs.length - 1 && left < 1.5 };
  }
}

// Steps from acceleration including gravity (m/s²): a peak over a moving baseline (walk/steps.js, its trial values)
export function stepCounter() {
  let base, previous, armed = false, last = -Infinity;
  return (time, x, y, z) => {
    if (![time, x, y, z].every(Number.isFinite)) return false;
    const magnitude = Math.hypot(x, y, z);
    if (previous === undefined || time <= previous || time - previous > 500) { previous = time; base = magnitude; armed = false; last = -Infinity; return false; }
    const dt = time - previous;
    previous = time;
    base += (1 - Math.exp(-dt / 700)) * (magnitude - base);
    const signal = magnitude - base;
    if (signal < 0.3) armed = true;
    if (!armed || signal < 1.25) return false;
    armed = false;
    if (time - last < 320) return false;
    last = time;
    return true;
  };
}

// Turns from the heading the phone gives (degrees, clockwise from north, or the gyro's integrated yaw): a change of
// more than 60° that holds for a second is a turn ("left" or "right"); the phone's own swaying is not.
export function turnDetector() {
  let ref = null, since = 0, cand = null;
  const diff = (a, b) => ((a - b + 540) % 360) - 180;
  return (time, heading) => {
    if (!Number.isFinite(heading)) return null;
    if (ref === null) { ref = heading; return null; }
    const d = diff(heading, ref);
    if (Math.abs(d) < 60) { cand = null; if (Math.abs(d) < 20) ref = ref + d * 0.02; return null; }
    const way = d > 0 ? "right" : "left";
    if (cand !== way) { cand = way; since = time; return null; }
    if (time - since < 1000) return null;
    ref = heading; cand = null;
    return way;
  };
}
