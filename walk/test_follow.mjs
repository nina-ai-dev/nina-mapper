// follow.js on synthetic walks: a visitor whose stride is not the one assumed, steps miscounted, a turn felt at each
// corner, a reference seen; node --test walk/test_follow.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { Follower, legGeometry, solve, turnDetector } from "../web/follow.js";

// an L then a T: 10 cells east, 8 south, 6 east (reception → hallway → Building 5's door → the room)
const path = [];
for (let x = 0; x <= 10; x++) path.push([x, 0]);
for (let y = 1; y <= 8; y++) path.push([10, y]);
for (let x = 11; x <= 16; x++) path.push([x, 8]);
const route = { to: "Cedar", legs: [{ floor: "g", path, refs: [{ name: "Blue clock", i: 5, kind: "sign" }, { name: "Building 5", i: 14, kind: "sign" }, { name: "Cedar", i: 24, kind: "meeting_room" }] }] };

test("corners and their turns", () => {
  const g = legGeometry(path);
  assert.deepEqual(g.corners.map((c) => [c.s, c.turn]), [[10, "right"], [18, "left"]]);
  assert.equal(g.length, 24);
});

test("least squares: two measurements of one value meet between them by their weights", () => {
  const x = solve(1, [{ a: { 0: 1 }, b: 0, sigma: 1 }, { a: { 0: 1 }, b: 3, sigma: 1 }, { a: { 1: 1 }, b: 1, sigma: 1 }]);
  assert.ok(Math.abs(x[0] - 1.5) < 1e-9);
});

// walk: a visitor of true stride (cells), counted steps off by miscount, turning at the corners
function walk(f, stride, { miscount = 0, see = null, turns = true } = {}) {
  let s = 0, next = 0;
  const corners = legGeometry(path).corners;
  const trace = [];
  while (s < 24) {
    s += stride;
    if (miscount && Math.round(s / stride) % miscount === 0) f.steps(2); else f.steps(1); // a step counted twice now and then
    if (turns && next < corners.length && s >= corners[next].s) { f.turn(corners[next].turn); next++; }
    if (see && Math.abs(s - see.s) < stride / 2) f.see(see.name);
    trace.push([s, f.where().s]);
  }
  return trace;
}

test("steps alone drift with a stride not the one assumed", () => {
  const f = new Follower(route);
  const t = walk(f, 0.5, { turns: false }); // a short stride: 0.5 m against 0.7 assumed
  const [s, est] = t.at(-1);
  assert.ok(est - Math.min(s, 24) > 4 || est === 24, `drifted ${est} at ${s}`);
});

test("the turns hold the visitor on the walk and teach the stride", () => {
  const f = new Follower(route);
  const t = walk(f, 0.5);
  for (const [s, est] of t.filter(([s]) => s > 11 && s < 17)) assert.ok(Math.abs(est - s) < 1.6, `at ${s} thought ${est}`);
  assert.ok(Math.abs(f.stride - 0.5) < 0.15, `stride ${f.stride}`);
});

test("a reference seen realigns at once", () => {
  const f = new Follower(route);
  f.steps(5); // five steps: 3.5 cells thought, a longer stride walked
  assert.ok(f.see("Blue clock"));
  assert.ok(Math.abs(f.where().s - 5) < 1, `${f.where().s}`);
  const g = new Follower(route);
  g.steps(2); // the phone in a pocket: two steps counted of many
  g.see("Building 5");
  assert.ok(Math.abs(g.where().s - 14) < 0.5, `re-anchored: ${g.where().s}`);
  assert.deepEqual(f.where().ahead.map((r) => r.name), ["Blue clock", "Building 5", "Cedar"]);
});

test("miscounted steps are corrected by the turns", () => {
  const f = new Follower(route);
  const t = walk(f, 0.7, { miscount: 4 });
  for (const [s, est] of t.filter(([s]) => s > 18.5 && s < 21)) assert.ok(Math.abs(est - s) < 2, `at ${s} thought ${est}`);
});

test("a turn not on the way is told, not forced", () => {
  const f = new Follower(route);
  f.steps(3);
  assert.equal(f.turn("left"), false);
  assert.match(f.where().said, /not on the way/);
  assert.ok(f.where().s < 4);
});

test("the stride learnt on one floor goes on to the next", () => {
  const two = { to: "Boardroom", legs: [route.legs[0], { floor: "f1", path: path.slice(0, 12), refs: [] }] };
  const f = new Follower(two);
  walk(f, 0.5);
  const learnt = f.stride;
  assert.ok(learnt < 0.62, `learnt ${learnt}`);
  f.nextLeg();
  for (let k = 0; k < 10; k++) f.steps(1);
  assert.ok(Math.abs(f.where().s - 10 * learnt) < 0.3, `next floor: ${f.where().s} for ten steps of ${learnt}`);
});

test("arrived at the end", () => {
  const f = new Follower(route);
  f.see("Cedar");
  assert.equal(f.where().arrived, true);
});

test("a long walk stays in its window", () => {
  const f = new Follower(route);
  for (let k = 0; k < 300; k++) f.steps(1);
  assert.ok(f.events.length <= 61);
  assert.equal(f.where().s, 24);
});

test("turn detector: a held change of heading is a turn, swaying is not", () => {
  const d = turnDetector(), out = [];
  for (let t = 0; t < 3000; t += 100) out.push(d(t, 10 + 15 * Math.sin(t / 200))); // swaying
  for (let t = 3000; t < 6000; t += 100) out.push(d(t, 100)); // turned right
  for (let t = 6000; t < 9000; t += 100) out.push(d(t, 10)); // and back left
  assert.deepEqual(out.filter(Boolean), ["right", "left"]);
});
