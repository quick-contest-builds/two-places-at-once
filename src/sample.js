// A made-up college fest, so there is something to try before pasting your own list. No real people in it.
import { rng } from './plan.js';

const VENUES = ['Main Stage', 'Open Air', 'Seminar Hall', 'Computer Lab', 'Art Room'];
// name, minutes, venues it can use, how popular it is
const EVENTS = {
  Dance: [['Solo Dance', 120, [0, 1], 2.4], ['Group Dance', 150, [0, 1], 2.6], ['Folk Dance', 90, [0, 1], 1.5], ['Street Dance Battle', 90, [0, 1], 1.7], ['Fashion Walk', 90, [0, 1], 1.6]],
  Music: [['Solo Singing', 120, [0, 1, 2], 2.3], ['Battle of Bands', 150, [0, 1], 1.8], ['Instrumental', 90, [0, 1, 2], 1.3], ['Beatbox', 60, [0, 1, 2], 1], ['Duet Singing', 90, [0, 1, 2], 1.5]],
  Stage: [['Mime', 90, [0, 1, 2], 1.2], ['Short Play', 150, [0, 2], 1.5], ['Stand-up Comedy', 60, [0, 1, 2], 1.4], ['Mono Acting', 60, [0, 2], 1.1], ['Short Film', 120, [2], 1.4]],
  Words: [['Debate', 120, [2, 4], 1.8], ['Quiz Finals', 120, [2, 3], 2.2], ['Extempore', 60, [2, 4], 1.2], ['Poetry Slam', 60, [1, 2, 4], 1.1], ['Mock Parliament', 120, [2, 0], 1.1], ['Creative Writing', 60, [3, 4], 1.1]],
  Code: [['Coding Sprint', 120, [3], 2.2], ['Bug Hunt', 60, [3], 1.6], ['Web Design', 120, [3], 1.6], ['Robo Race', 90, [1, 4], 1.7], ['Paper Talks', 120, [2, 3], 1.2], ['Gaming', 150, [3], 2.1]],
  Art: [['Face Painting', 90, [4], 1.3], ['Rangoli', 120, [1, 4], 1.7], ['Sketching', 90, [4], 1.3], ['Photography', 60, [3, 4], 1.7], ['Clay Modelling', 90, [4], 0.9], ['Mehndi', 90, [4], 1.2], ['Collage', 60, [4], 0.8]],
};
// Events where people go on one after another, so an early or a late turn is possible.
const TURNS = ['Solo Dance', 'Solo Singing', 'Instrumental', 'Beatbox', 'Duet Singing', 'Stand-up Comedy', 'Mono Acting', 'Extempore', 'Poetry Slam', 'Paper Talks'];
const FIRST = 'Aarav Abinaya Aditi Ajay Akshara Amal Ananya Anjali Arjun Arun Asha Bala Bhavya Charan Deepa Devi Dinesh Divya Farah Fathima Gauri Gokul Hari Imran Indu Ishaan Jaya Jenny John Kabir Kala Karthik Kavin Kavya Keerthi Lakshmi Lavanya Leo Madhan Maya Meena Mohan Nandini Naveen Neha Nila Nithya Omar Pavithra Pooja Prakash Priya Rahul Raj Ravi Riya Rohan Sana Sanjay Sara Selvi Shreya Siddharth Sneha Suresh Swathi Tara Tejas Uma Varun Vidya Vijay Vikram Yamini Yusuf Zara'.split(' ');

export function sampleFest(seed = 2027, count = 420) {
  const R = rng(seed), types = Object.keys(EVENTS), events = [], pull = [];
  // The order a committee would list them in: one from each type in turn.
  for (let i = 0; i < 7; i++) for (const type of types) {
    const e = EVENTS[type][i];
    if (e) { events.push({ name: e[0], mins: e[1], where: e[2], type, turns: TURNS.includes(e[0]) }); pull.push(e[3]); }
  }
  const people = [], used = new Set();
  while (people.length < count) {
    let name;
    do name = FIRST[Math.floor(R() * FIRST.length)] + ' ' + String.fromCharCode(65 + Math.floor(R() * 26)) + '.'; while (used.has(name));
    used.add(name);
    // People lean towards one or two types, and most sign up for two or three events.
    const love = types[Math.floor(R() * types.length)], like = types[Math.floor(R() * types.length)];
    const want = [1, 2, 2, 2, 3, 3, 3, 4, 4, 5][Math.floor(R() * 10)], picked = new Set();
    const w = events.map((e, i) => pull[i] * (e.type === love ? 4.5 : e.type === like ? 2.2 : 0.5));
    for (let g = 0; picked.size < want && g < 60; g++) {
      let t = R() * w.reduce((a, b) => a + b, 0), k = 0;
      while ((t -= w[k]) > 0 && k < w.length - 1) k++;
      picked.add(k);
    }
    people.push({ name, events: [...picked].sort((a, b) => a - b) });
  }
  return {
    title: 'Sample fest',
    days: [{ name: 'Friday', start: 540, end: 1200 }, { name: 'Saturday', start: 540, end: 1200 }],
    venues: VENUES.map((name) => ({ name })), events, people, gap: 10,
  };
}
