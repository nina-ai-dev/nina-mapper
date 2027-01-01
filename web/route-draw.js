// route-draw: a route of the office map drawn on a canvas, one floor at a time: the floor's grid (walls dark, floor
// light, doors and landings marked) and the walk on it, its start a ring and its end a dot. Shared by her card
// (mapper-card.js) and the visitor's phone (phone.js). A route is the plugin's mapper_route: {to, floor, say, legs:
// [{floor, path: [[x, y]…]}], floors: {KEY: {name, rows}}}.
const COLORS = { "|": "#3b4650", "-": "#3b4650", "#": "#e9eef2", ".": "#f7f9fb", "+": "#ffd36b", "<": "#8fd3ff", " ": "transparent" };

// crop: the route with each floor cut to the walk's box and a margin (a QR code's grant carries at most 64 KB).
export function crop(route, margin = 4) {
  const floors = {}, legs = [];
  for (const leg of route.legs || []) {
    const f = route.floors?.[leg.floor];
    if (!f || !leg.path?.length) continue;
    const xs = leg.path.map((p) => p[0]), ys = leg.path.map((p) => p[1]);
    const x0 = Math.max(0, Math.min(...xs) - margin), y0 = Math.max(0, Math.min(...ys) - margin);
    const x1 = Math.min(f.rows[0].length - 1, Math.max(...xs) + margin), y1 = Math.min(f.rows.length - 1, Math.max(...ys) + margin);
    const key = leg.floor + "@" + legs.length;
    floors[key] = { name: f.name, rows: f.rows.slice(y0, y1 + 1).map((r) => r.slice(x0, x1 + 1)) };
    legs.push({ floor: key, path: leg.path.map(([x, y]) => [x - x0, y - y0]), ...(leg.refs ? { refs: leg.refs } : {}) }); // refs: by index on the path, as they were
  }
  return { ...route, legs, floors };
}

// grid: a floor's cells on a canvas fitted to its width; its cell size, for what is drawn over it.
function grid(canvas, f) {
  const rows = f.rows, W = rows[0].length, H = rows.length;
  const width = canvas.clientWidth || 320, cell = Math.min(14, Math.max(2, Math.floor(width / W))); // a small floor not blown up
  canvas.style.width = Math.min(width, W * cell) + "px";
  const dpr = window.devicePixelRatio || 1;
  canvas.width = W * cell * dpr; canvas.height = H * cell * dpr;
  canvas.style.height = H * cell + "px";
  const g = canvas.getContext("2d");
  g.scale(dpr, dpr);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = COLORS[rows[y][x]] || "#f7f9fb";
    if (c === "transparent") continue;
    g.fillStyle = c; g.fillRect(x * cell, y * cell, cell, cell);
  }
  return { g, cell };
}

// floor: a floor alone (her page before anyone asks the way).
export function floor(canvas, f) { grid(canvas, f); }

// draw: one leg on a canvas, fitted to its width; step: how far along the walk to mark (Infinity: all of it).
export function draw(canvas, route, n, step = Infinity) {
  const leg = route.legs[n];
  const { g, cell } = grid(canvas, route.floors[leg.floor]);
  const at = ([x, y]) => [x * cell + cell / 2, y * cell + cell / 2];
  const path = leg.path.slice(0, Math.min(leg.path.length, step + 1));
  g.lineWidth = Math.max(2, cell * 0.5); g.lineCap = g.lineJoin = "round"; g.strokeStyle = "#e5484d";
  g.beginPath();
  path.forEach((p, i) => (i ? g.lineTo(...at(p)) : g.moveTo(...at(p))));
  g.stroke();
  const [sx, sy] = at(leg.path[0]), [ex, ey] = at(leg.path.at(-1));
  g.lineWidth = 2; g.strokeStyle = "#1b6ef3"; g.fillStyle = "#fff";
  g.beginPath(); g.arc(sx, sy, Math.max(4, cell), 0, 7); g.fill(); g.stroke();
  g.fillStyle = "#e5484d"; g.beginPath(); g.arc(ex, ey, Math.max(4, cell), 0, 7); g.fill();
}

// you: a leg drawn with the visitor's place on it (a point between cells, [x, y]) and the walk behind them dimmed
export function you(canvas, route, n, at) {
  draw(canvas, route, n);
  const f = route.floors[route.legs[n].floor], W = f.rows[0].length;
  const cell = parseFloat(canvas.style.width) / W, g = canvas.getContext("2d");
  const x = at[0] * cell + cell / 2, y = at[1] * cell + cell / 2;
  g.fillStyle = "rgba(27,110,243,.18)"; g.beginPath(); g.arc(x, y, Math.max(10, cell * 2.2), 0, 7); g.fill();
  g.fillStyle = "#1b6ef3"; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, Math.max(5, cell * 0.9), 0, 7); g.fill(); g.stroke();
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
