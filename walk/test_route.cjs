// Directions over the editor's sample office: words, one-way and closed doors, floors by lift or stairs, step-free.
const assert = require('node:assert/strict');
const E = require('./level.js'), D = require('./route.js');

const idOf = (m, name) => (m.spaces.find((s) => E.zone(m, s.id)?.name === name) || m.marks.find((k) => k.name === name)).id;
const row = (t, name) => t.find((r) => r.name === name && !r.extra);

// the sample: Reception's door into the Gallery, Studio and Pine north of it, the Library and Workshop south
let m = E.sample();
const rec = idOf(m, 'Reception');
let t = D.table(m, rec);
assert.deepEqual(row(t, 'Studio').say, ['From Reception, go out into the Gallery.', 'Turn left along the Gallery about 9 m.', 'Turn left into Studio.']);
assert.deepEqual(row(t, 'Workshop').say.at(-1), 'Turn right into Workshop.');
assert.deepEqual(row(t, 'Blue clock').say.at(-1), 'Blue clock is ahead.');
assert.equal(row(t, 'Cedar').unreachable, true, 'Cedar has no door in the sample');
assert(!t.some((r) => r.name === 'Gallery' || r.name === 'Lift'), 'hallways and shafts are no destinations');
assert(!t.some((r) => r.to === rec), 'not to where she is');
const studio = row(t, 'Studio');
assert.equal(studio.levels.length, 1);
assert.deepEqual(studio.levels[0].path[0].length, 2);
assert(studio.levels[0].path.every(([x, y]) => '.#+<'.includes(m.levels[0].rows[y][x])), 'the walk keeps to floor and doors');

// a one-way door is walked its way only; a closed one not at all
m = E.sample();
const pineDoor = m.gates.find((g) => String(g.at) === '24,9');
pineDoor.way = [0, 1]; // out of Pine only (down, into the Gallery)
assert.equal(D.route(m, rec, idOf(m, 'Pine')), null, 'into Pine against its one-way door');
assert(D.route(m, idOf(m, 'Pine'), rec), 'out of Pine with it');
pineDoor.way = [0, 0];
assert.equal(D.route(m, idOf(m, 'Pine'), rec), null, 'a closed door');

// a second floor by lift (30 s) or by stairs (8 s, shorter): step-free takes the lift
m = E.sample();
const up = 1;
E.paint(m, up, E.box([1, 1], [32, 19]), '|');
E.space(m, up, E.box([22, 2], [27, 8]), 'Boardroom', 'room');
E.space(m, up, E.box([2, 10], [31, 10]), 'Landing', 'hallway');
E.gate(m, up, [26, 9]);
// the lift (sample: Lift A at [29,5], in its shaft) opens onto the Gallery on both floors for this test
for (const l of [0, up]) for (const p of [[29, 6], [29, 7], [29, 8]]) E.write(m, l, p, '.');
E.gate(m, 0, [29, 9]);
E.gate(m, up, [29, 9]);
m.levels[up].rows = m.levels[up].rows.map((r, y) => (y >= 5 && y <= 8 ? r.slice(0, 29) + '.' + r.slice(30) : r));
E.write(m, up, [29, 5], '<');
E.write(m, 0, [4, 10], '.'); E.write(m, up, [4, 10], '.');
E.link(m, { level: 0, at: [4, 10] }, { level: up, at: [4, 10] }, 'stair', 'West stairs', 'West stairs · 1', 8);
m.zones.find((z) => z.id === m.levels[up].storey).name = 'First floor';
t = D.table(m, rec);
const fast = t.filter((r) => r.name === 'Boardroom');
assert.equal(fast.length, 2, 'the shortest by stairs, and a step-free one besides');
assert.equal(fast[0].stepFree, false);
assert(fast[0].say.some((s) => s === 'Take the stairs up to First floor.'), fast[0].say.join(' | '));
assert.equal(fast[1].stepFree, true);
assert(fast[1].say.some((s) => s === 'Take Lift A up to First floor.'), fast[1].say.join(' | '));
assert.equal(fast[1].levels.length, 2);
assert.equal(fast[1].say.at(-1), 'Turn right into Boardroom.', 'the walk after the lift has its words');
assert(fast[1].say.includes('Turn left to the Lift.'), fast[1].say.join(' | '));
assert.equal(fast[1].levels[1].name, 'First floor');
assert.equal(D.route(m, rec, idOf(m, 'Boardroom'), { stepFree: true }).links[0].link.kind, 'lift');
// with the lift gone, no step-free way: the table says only the stairs
m.links = m.links.filter((k) => k.kind !== 'lift');
t = D.table(m, rec);
assert.equal(t.filter((r) => r.name === 'Boardroom').length, 1);

console.log('Directions: words, one-way and closed doors, floors by lift or stairs, step-free passed.');
