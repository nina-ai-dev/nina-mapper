// The plugin's test directions (mapper/testdata/routes.json): the sample office with a first floor, its stairs and
// its lift, published from Reception: node walk/fixture.cjs > mapper/testdata/routes.json
const E = require('./level.js'), D = require('./route.js');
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
m.zones.find((z) => z.id === m.levels[up].storey).name = 'First floor';
E.zone(m, m.spaces.find((s) => E.zone(m, s.id).name === 'Cedar').id).words = ['214'];
E.gate(m, 0, [28, 11]); // Cedar's door, for the fixture
const rec = m.spaces.find((s) => E.zone(m, s.id).name === 'Reception').id;
const doc = D.publish('Garden offices', m, 0, rec);
doc.saved = '2026-12-26T20:00:00.000Z';
process.stdout.write(JSON.stringify(doc) + '\n');
