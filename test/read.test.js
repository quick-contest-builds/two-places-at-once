import test from 'node:test';
import assert from 'node:assert/strict';
import { table, guess, readSheet, readTime, checkFest } from '../src/read.js';
import { toCSV, toMessage, clock, clashMessage, dayOf, toCalendar } from '../src/write.js';
import { sampleFest } from '../src/sample.js';
import * as P from '../src/plan.js';

const read = (t) => { const r = table(t), g = guess(r); return { g, ...readSheet(r, g) }; };

test('Google Form export with tick boxes', () => {
  const r = read('Timestamp,Email Address,Full Name,Department,Which events are you joining?\n' +
    '12/1/2026 10:00:00,a@x.in,Asha R,CSE,"Solo Dance, Debate"\n12/1/2026 10:01:00,b@x.in,Bala K,ECE,"debate, Quiz"\n' +
    '12/1/2026 10:02:00,a@x.in,Asha R,CSE,Quiz\n12/1/2026 10:03:00,c@x.in,Charan,CSE,\n');
  assert.equal(r.g.kind, 'list');
  assert.deepEqual(r.events, ['Solo Dance', 'Debate', 'Quiz']);
  assert.deepEqual(r.people, [{ name: 'Asha R', events: [0, 1, 2] }, { name: 'Bala K', events: [1, 2] }]);
  assert.equal(r.notes.length, 2);
});
test('one row per sign-up, pasted from a sheet with tabs', () => {
  const r = read('Name\tEvent\nAsha\tRelay\nAsha\tLong Jump\nBala\tRelay\nBala\tRelay\n');
  assert.equal(r.g.kind, 'rows');
  assert.deepEqual(r.people, [{ name: 'Asha', events: [0, 1] }, { name: 'Bala', events: [0] }]);
  assert.deepEqual(r.notes, []);
});
test('one column per event', () => {
  const r = read('Roll No,Student Name,Dance,Song,Quiz\n1,Asha,x,,x\n2,Bala,,yes,no\n3,Charan,1,0,1\n');
  assert.equal(r.g.kind, 'grid');
  assert.deepEqual(r.events, ['Dance', 'Song', 'Quiz']);
  assert.deepEqual(r.people.map((p) => p.events), [[0, 2], [1], [0, 2]]);
});
test('department is not mistaken for the event', () => {
  let t = 'Name,Department,Year,Events\n';
  for (let i = 0; i < 40; i++) t += `P${i},${['CSE', 'ECE'][i % 2]},${1 + (i % 4)},"${['Relay, Quiz', 'Song', 'Quiz, Song, Chess'][i % 3]}"\n`;
  assert.deepEqual(read(t).events, ['Relay', 'Quiz', 'Song', 'Chess']);
});
test('quotes, line breaks in cells and empty input', () => {
  assert.deepEqual(table('a,b\n"x ""y""\nz",2\n'), [['a', 'b'], ['x "y"\nz', '2']]);
  assert.deepEqual(table(''), []);
  assert.equal(guess(table('hello')).events, -1);
});
test('times', () => {
  assert.equal(readTime('9:30'), 570); assert.equal(readTime('2 pm'), 840); assert.equal(readTime('12:15 am'), 15);
  assert.equal(readTime('25:00'), null); assert.equal(readTime('soon'), null);
  assert.equal(clock(780), '1 pm'); assert.equal(clock(0), '12 am'); assert.equal(clock(570), '9:30 am');
});
test('a saved fest comes back the same, and a broken one is refused', () => {
  const f = sampleFest(4, 60), plan = P.draftBySheet(f), back = checkFest(JSON.parse(JSON.stringify({ ...f, plan })));
  assert.deepEqual(back.plan, plan);
  assert.equal(P.countDoubleBooked(back.fest, back.plan), P.countDoubleBooked(f, plan));
  assert.throws(() => checkFest({})); assert.throws(() => checkFest({ ...f, people: [{ name: 'x', events: [999] }] }));
});
test('what gets sent', () => {
  const f = sampleFest(4, 120), plan = P.draftByEye(f);
  f.events[0].name = '=1+1, "x"';
  const csv = toCSV(f, plan);
  assert.ok(csv.includes(`"'=1+1, ""x"""`)); assert.equal(csv.trim().split('\r\n').length, f.events.length + 1);
  assert.equal(toMessage(f, plan).split('\n').length, 1 + 2 * f.days.length + f.events.length);
  const c = P.clashes(f, plan)[0];
  assert.ok(clashMessage(f, plan, c).includes(f.people[c.people[0]].name));
  assert.equal(dayOf(f, plan, 0).split('\n').length, 1 + f.people[0].events.length);
});
test('a comma inside brackets stays in the event name', () => {
  assert.deepEqual(read('Name,Roll,Events\nA,1,"Dance (solo, duet), Quiz"\nB,2,"Quiz, Dance (solo, duet)"\n').events, ['Dance (solo, duet)', 'Quiz']);
});
test('without a roll number, joined names come with a warning', () => {
  assert.match(read('Name,Events\nAsha,"Quiz, Song"\nAsha,"Song, Quiz"\n').notes.join(' '), /same name/);
});
test('a calendar file', () => {
  const f = sampleFest(4, 60), plan = P.draftByEye(f), ics = toCalendar(f, plan, 0, '2027-01-30');
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, f.people[0].events.length);
  assert.ok(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));
  const e = f.people[0].events.find((x) => plan[x].d === 1); if (e !== undefined) assert.ok(ics.includes('DTSTART:20270131T'));
});
test('ticks and the date come back from a saved fest, and odd ones are refused', () => {
  const f = { ...sampleFest(4, 60), date: '2027-01-29', here: { 2: [0, 5, 5], 999: [1] } }, back = checkFest(JSON.parse(JSON.stringify(f))).fest;
  assert.equal(back.date, '2027-01-29'); assert.deepEqual(back.here, { 2: [0, 5] });
  assert.equal(checkFest({ ...f, date: '<b>' }).fest.date, '');
  assert.throws(() => checkFest({ ...f, here: { 2: [9999] } }));
});
