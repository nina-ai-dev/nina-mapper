// Directions over a building's grid (the editor's place.File): the shortest walk from her place to each named space,
// in words a visitor can follow, for the office to check before Nina says them. Pure functions: no DOM, no network.
//
// The grid (level.js): '.' a room's floor, '#' a hallway's, '+' a door, '<' a stair's or lift's landing, '|' and '-'
// walls, ' ' unknown. A door's gate may be one-way (way: the direction it is walked through) or closed (way [0,0]).
// A link joins two landings on different floors; a stair is never step-free.
const Directions = (() => {
  const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left: one step clockwise is a right turn
  const walkable = (c) => c === '.' || c === '#' || c === '+' || c === '<';
  const TURN = 3; // a turn costs as much as three cells: the walk keeps straight where it can
  const named = (z) => z && typeof z.name === 'string' && z.name.trim() !== '';
  const zoneOf = (m, id) => m.zones.find((z) => z.id === id);

  // Heap of [cost, state].
  class Heap {
    constructor() { this.a = []; }
    push(c, s) {
      const a = this.a; a.push([c, s]);
      for (let i = a.length - 1; i > 0;) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; }
    }
    pop() {
      const a = this.a, top = a[0], last = a.pop();
      if (a.length) {
        a[0] = last;
        for (let i = 0; ;) {
          const l = 2 * i + 1, r = l + 1; let k = i;
          if (l < a.length && a[l][0] < a[k][0]) k = l;
          if (r < a.length && a[r][0] < a[k][0]) k = r;
          if (k === i) break; [a[i], a[k]] = [a[k], a[i]]; i = k;
        }
      }
      return top;
    }
    get size() { return this.a.length; }
  }

  // targets: the cells of a named space or mark, as {level, at}
  function cellsOf(m, id) {
    const s = m.spaces.find((x) => x.id === id);
    if (s) return s.cells.map((at) => ({ level: s.level, at }));
    const k = m.marks.find((x) => x.id === id);
    if (k) return [{ level: k.level, at: k.at }];
    return [];
  }

  // places: what a visitor may ask for: named spaces (not hallways, shafts or stairwells) and named marks
  function places(m) {
    const out = [];
    for (const s of m.spaces) {
      const z = zoneOf(m, s.id);
      if (named(z) && !['hallway', 'elevator_shaft', 'stairwell'].includes(z.class)) out.push({ id: s.id, name: z.name.trim(), kind: z.class, level: s.level, words: z.words || [] });
    }
    for (const k of m.marks) if (named(k)) out.push({ id: k.id, name: k.name.trim(), kind: k.kind, level: k.level, words: [] });
    return out;
  }

  // route: the cheapest walk from one place to another, or null. stepFree: no stairs.
  function route(m, from, to, { stepFree = false } = {}) {
    const L = m.levels, W = (l) => L[l].rows[0].length, H = (l) => L[l].rows.length;
    const cell = (l, [x, y]) => L[l]?.rows[y]?.[x];
    const key = (l, x, y, d) => ((l * 512 + y) * 512 + x) * 5 + d; // d 4: no heading yet (a start, a landing)
    const gates = new Map(m.gates.map((g) => [g.level + ':' + g.at, g]));
    const landings = new Map();
    for (const t of m.links) {
      if (stepFree && t.kind === 'stair') continue;
      for (const [a, b] of [[t.a, t.b], [t.b, t.a]]) {
        const k = a.level + ':' + a.at;
        if (!landings.has(k)) landings.set(k, []);
        landings.get(k).push({ to: b, link: t });
      }
    }
    const goal = new Set(cellsOf(m, to).map((c) => c.level + ':' + c.at));
    const start = cellsOf(m, from);
    if (!start.length || !goal.size) return null;
    const best = new Map(), back = new Map(), heap = new Heap();
    for (const s of start) { const k = key(s.level, s.at[0], s.at[1], 4); best.set(k, 0); heap.push(0, [s.level, s.at[0], s.at[1], 4]); }
    const passes = (l, from, d) => { // a step out of from in direction d, through a door's gate
      const g = gates.get(l + ':' + from) || null;
      if (!g) return true;
      if (Array.isArray(g.way) && g.way[0] === 0 && g.way[1] === 0) return false;
      return !Array.isArray(g.way) || (g.way[0] === dirs[d][0] && g.way[1] === dirs[d][1]);
    };
    const into = (l, at, d) => { // a step into a door's cell must be in its way too
      const g = gates.get(l + ':' + at) || null;
      if (!g) return true;
      if (Array.isArray(g.way) && g.way[0] === 0 && g.way[1] === 0) return false;
      return !Array.isArray(g.way) || (g.way[0] === dirs[d][0] && g.way[1] === dirs[d][1]);
    };
    let end = null;
    while (heap.size) {
      const [c, s] = heap.pop(), [l, x, y, d] = s, k = key(l, x, y, d);
      if (c > best.get(k)) continue;
      if (goal.has(l + ':' + [x, y])) { end = k; break; }
      for (let nd = 0; nd < 4; nd++) {
        const nx = x + dirs[nd][0], ny = y + dirs[nd][1];
        if (nx < 0 || ny < 0 || nx >= W(l) || ny >= H(l) || !walkable(cell(l, [nx, ny]))) continue;
        if (!passes(l, [x, y], nd) || !into(l, [nx, ny], nd)) continue;
        const nc = c + 1 + (d < 4 && d !== nd ? TURN : 0), nk = key(l, nx, ny, nd);
        if (nc < (best.get(nk) ?? Infinity)) { best.set(nk, nc); back.set(nk, k); heap.push(nc, [l, nx, ny, nd]); }
      }
      for (const { to: b, link } of landings.get(l + ':' + [x, y]) || []) {
        const nc = c + Math.max(1, link.seconds | 0), nk = key(b.level, b.at[0], b.at[1], 4);
        if (nc < (best.get(nk) ?? Infinity)) { best.set(nk, nc); back.set(nk, k); heap.push(nc, [b.level, b.at[0], b.at[1], 4]); }
      }
    }
    if (end === null) return null;
    const path = [];
    for (let k = end; k !== undefined; k = back.get(k)) {
      const d = k % 5, r = (k - d) / 5, x = r % 512, y = ((r - x) / 512) % 512, l = Math.floor(r / 512 / 512);
      path.push({ level: l, at: [x, y] });
    }
    path.reverse();
    const links = [];
    for (let i = 1; i < path.length; i++) {
      if (path[i].level !== path[i - 1].level) {
        const a = path[i - 1], b = path[i];
        const t = m.links.find((t) => (t.a.level === a.level && String(t.a.at) === String(a.at) && t.b.level === b.level && String(t.b.at) === String(b.at)) ||
          (t.b.level === a.level && String(t.b.at) === String(a.at) && t.a.level === b.level && String(t.a.at) === String(b.at)));
        links.push({ index: i, link: t });
      }
    }
    return { path, links, cost: best.get(end), stepFree: !links.some((x) => x.link?.kind === 'stair') };
  }

  const floorName = (m, l) => zoneOf(m, m.levels[l].storey)?.name || 'floor ' + (m.editor?.floors?.[l]?.number ?? l);
  const floorNumber = (m, l) => m.editor?.floors?.[l]?.number ?? l;
  const turnWord = (a, b) => ['straight on', 'right', 'back', 'left'][(b - a + 4) % 4];
  const dirOf = (p, q) => dirs.findIndex(([x, y]) => q[0] - p[0] === x && q[1] - p[1] === y);

  // words: a route in sentences a visitor can follow (a draft the office checks and may rewrite)
  function words(m, r, from, to) {
    const own = m.levels.map(() => new Map());
    for (const s of m.spaces) for (const p of s.cells) own[s.level].set(String(p), s.id);
    const nameOf = (id) => { const z = zoneOf(m, id) || m.marks.find((k) => k.id === id); return named(z) ? z.name.trim() : ''; };
    const classOf = (id) => zoneOf(m, id)?.class || '';
    const marksNear = (l, p) => m.marks.filter((k) => k.level === l && named(k) && k.id !== from && k.id !== to && Math.abs(k.at[0] - p[0]) + Math.abs(k.at[1] - p[1]) <= 2);
    const metres = (l, n) => (m.levels[l].metres_per_cell === 1 && n >= 3 ? ` about ${n} m` : '');
    const say = [];
    const legs = []; // per floor: its cells between landings
    let cur = [r.path[0]];
    for (let i = 1; i < r.path.length; i++) {
      if (r.path[i].level !== r.path[i - 1].level) { legs.push(cur); cur = [r.path[i]]; } else cur.push(r.path[i]);
    }
    legs.push(cur);
    const goal = nameOf(to), fromName = nameOf(from) || 'here';
    legs.forEach((leg, n) => {
      const l = leg[0].level;
      // runs: straight pieces of the walk
      const runs = [];
      for (let i = 1; i < leg.length; i++) {
        const d = dirOf(leg[i - 1].at, leg[i].at);
        if (runs.length && runs.at(-1).d === d) { runs.at(-1).to = i; runs.at(-1).n++; } else runs.push({ d, from: i - 1, to: i, n: 1 });
      }
      // the named space a run walks into (the last different owner on it), its landmarks at its end
      const enters = (run) => {
        let id = '';
        const start = own[l].get(String(leg[run.from].at));
        for (let i = run.from + 1; i <= run.to; i++) { const o = own[l].get(String(leg[i].at)); if (o && o !== start && nameOf(o)) id = o; }
        return id;
      };
      const along = (run) => { const o = own[l].get(String(leg[Math.min(run.to, run.from + 1)].at)); return o && classOf(o) === 'hallway' && nameOf(o) ? o : ''; };
      const lead = n === 0 ? `From ${fromName}` : 'Out of the ' + (r.links[n - 1]?.link?.kind === 'stair' ? 'stairs' : 'lift');
      runs.forEach((run, i) => {
        const into = enters(run), hall = along(run), far = metres(l, run.n);
        const at = marksNear(l, leg[run.from].at)[0];
        const place = (id) => (classOf(id) === 'hallway' ? `out into the ${nameOf(id)}` :
          ['elevator_shaft', 'stairwell'].includes(classOf(id)) ? `to the ${nameOf(id)}` : `into ${id === to ? goal : nameOf(id)}`);
        let s;
        if (i === 0) s = `${lead}, go` + (into ? `${far} ${place(into)}` : hall ? ` along the ${nameOf(hall)}${far}` : `${far || ' ahead'}`);
        else {
          const turn = turnWord(runs[i - 1].d, run.d);
          s = (at ? `At the ${at.name.trim()}, turn ${turn}` : `Turn ${turn}`) +
            (into && classOf(into) !== 'hallway' ? ` ${place(into)}` : hall ? ` along the ${nameOf(hall)}${far}` : far ? ` and go${far}` : '');
        }
        say.push(s + '.');
      });
      if (n < r.links.length) {
        const t = r.links[n].link, next = r.path[r.links[n].index].level, a = floorNumber(m, l), b = floorNumber(m, next);
        const what = t?.kind === 'stair' ? 'the stairs' : 'the lift';
        const name = (t && m.editor?.info?.[t.id]?.name) || '';
        say.push(`Take ${name && t?.kind !== 'stair' ? name : what} ${b > a ? 'up' : 'down'} to ${floorName(m, next)}.`);
      }
    });
    if (!say.length) say.push(`${goal} is right here.`);
    else if (!say.at(-1).endsWith(`into ${goal}.`)) say.push(`${goal} is ahead.`);
    return say;
  }

  // table: directions from one place to every other, each a draft for the office: {to, name, floor, say, stepFree,
  // levels: [{level, name, rows, path}]}, and a step-free one besides where the shortest uses stairs.
  function table(m, from) {
    const out = [];
    for (const p of places(m)) {
      if (p.id === from) continue;
      const one = (stepFree) => {
        const r = route(m, from, p.id, { stepFree });
        if (!r) return null;
        const levels = [];
        for (const c of r.path) {
          if (!levels.length || levels.at(-1).level !== c.level) levels.push({ level: c.level, name: floorName(m, c.level), rows: m.levels[c.level].rows, path: [] });
          levels.at(-1).path.push(c.at);
        }
        return { to: p.id, name: p.name, kind: p.kind, words: p.words, floor: floorName(m, p.level), say: words(m, r, from, p.id), stepFree: r.stepFree, levels };
      };
      const a = one(false);
      if (!a) { out.push({ to: p.id, name: p.name, floor: floorName(m, p.level), unreachable: true }); continue; }
      out.push(a);
      if (!a.stepFree) { const b = one(true); if (b) out.push(b); }
    }
    return out;
  }

  // refs: what a visitor sees along one floor's walk, for their phone to place them on it: each named sign (a mark
  // within two cells of the walk) and each named room or hallway the walk enters, at the walk's cell nearest it
  // ({name, i, kind}: i its index on the path), in the order met; her own place left out.
  function refs(m, l, path, from) {
    const own = new Map();
    for (const s of m.spaces) if (s.level === l) for (const p of s.cells) own.set(String(p), s.id);
    const nameOf = (z) => (named(z) ? z.name.trim() : '');
    const out = [], seen = new Set();
    const add = (name, i, kind) => { if (name && !seen.has(name)) { seen.add(name); out.push({ name, i, kind }); } };
    const startName = nameOf(zoneOf(m, from) || m.marks.find((k) => k.id === from));
    if (startName) seen.add(startName);
    // a named mark's room where the floor has no painted spaces: the cells around it inside its walls and doors,
    // and its doors (the doors' cells next to them): passing a door, its room's name is on it
    const rows = m.levels[l].rows, inside = new Map(), doors = new Map();
    const open = (x, y) => ['.', '#', '<'].includes(rows[y]?.[x]);
    for (const k of m.marks) {
      if (k.level !== l || !named(k) || k.id === from || !open(k.at[0], k.at[1])) continue;
      const seen = new Set([String(k.at)]), todo = [k.at];
      while (todo.length && seen.size <= 400) {
        const [x, y] = todo.pop();
        for (const [dx, dy] of dirs) {
          const q = [x + dx, y + dy], key = String(q);
          if (seen.has(key)) continue;
          if (rows[q[1]]?.[q[0]] === '+') { doors.set(key, [...(doors.get(key) || []), k]); continue; }
          if (open(...q)) { seen.add(key); todo.push(q); }
        }
      }
      if (seen.size <= 400) for (const c of seen) if (!inside.has(c)) inside.set(c, k); // a closed room, not the whole floor
    }
    path.forEach((p, i) => {
      for (const k of m.marks) if (k.level === l && k.id !== from && Math.abs(k.at[0] - p[0]) + Math.abs(k.at[1] - p[1]) <= 2) add(nameOf(k), i, k.kind || 'sign');
      const o = own.get(String(p));
      if (o && o !== from) add(nameOf(zoneOf(m, o)), i, zoneOf(m, o)?.class || 'room');
      const k = inside.get(String(p));
      if (k) add(nameOf(k), i, 'room'); // walked into
      for (const [dx, dy] of [[0, 0], ...dirs]) for (const d of doors.get(String([p[0] + dx, p[1] + dy])) || []) add(nameOf(d), i, 'door'); // its door passed
    });
    return out.sort((a, b) => a.i - b.i);
  }

  // publish: the directions from her place in one building of a site, as Nina keeps them (nina.routes/1): each
  // floor's grid once, each route's words (the office's, where it changed the draft and the draft is still the same;
  // else the new draft, marked changed) and its walk on each floor. kept: the last published, by route id.
  function publish(site, m, b, from, kept = {}) {
    const building = zoneOf(m, 'building')?.name || m.zones.find((z) => z.class === 'building')?.name || '';
    const same = (a, c) => Array.isArray(a) && Array.isArray(c) && a.length === c.length && a.every((x, k) => x === c[k]);
    const floors = {}, routes = [];
    for (const r of table(m, from)) {
      if (r.unreachable) continue;
      const id = r.to + ':' + (r.stepFree ? 'free' : 'stairs'), last = kept[id];
      const legs = r.levels.map((lv) => {
        const key = 'b' + b + 'l' + lv.level;
        floors[key] ??= { building, name: lv.name, rows: lv.rows };
        return { floor: key, path: lv.path, refs: refs(m, lv.level, lv.path, from) };
      });
      const changed = !!last && !same(last.draft, r.say);
      routes.push({ id, name: r.name, words: r.words || [], building, floor: r.floor, step_free: r.stepFree,
        say: last && !changed ? last.say : r.say, draft: r.say, changed, legs });
    }
    const z = zoneOf(m, from) || m.marks.find((k) => k.id === from);
    return { format: 'nina.routes/1', site, from: z?.name?.trim() || '', building, saved: new Date().toISOString(), floors, routes };
  }

  return { route, words, table, places, floorName, publish };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Directions;
