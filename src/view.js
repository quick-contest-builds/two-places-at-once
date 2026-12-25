// The 3D cloth: time runs left to right, each place has its own strip, each person is a thread.
// A red arch joins two events that one person signed up for and that run at the same time.
// So the cloth lies flat when everyone can make everything.
import * as THREE from '../vendor/three.module.min.js';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { clock } from './write.js';

export const DYES = ['#f4a62a', '#3dbfb0', '#b7a5f2', '#a5cf63', '#f3e4c3', '#62a8e8', '#e79ac4', '#d9b18c'];
const RED = '#ff4a3d', NIGHT = '#171a3f', STRIP = '#232760', LINE = '#3b4185';
const LANE = 1, THICK = 0.13, DAYGAP = 1.25, MAXTHREADS = 700;
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export function createView(canvas, { context, makeCanvas = () => document.createElement('canvas'), font = 'Anek Latin', still = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, 1, 0.1, 200);
  scene.background = new THREE.Color(NIGHT);
  scene.add(new THREE.HemisphereLight('#ffffff', '#6a6fc0', 2.6));
  const sun = new THREE.DirectionalLight('#fff3d6', 1.4); sun.position.set(-4, 9, 6); scene.add(sun);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enablePan: false, enableZoom: false, minPolarAngle: 0.15, maxPolarAngle: 1.35, rotateSpeed: 0.6, enableDamping: true });
  canvas.style.touchAction = 'pan-y'; // a sideways drag turns the cloth, an up-and-down drag still scrolls the page

  let fest = null, ground = new THREE.Group(), tiles = null, labels = [], W = 1, H = 1, touched = false, zoom = 1;
  let from = [], to = [], live = [], clockAt = 0, playing = null, focus = null, spread = [], colour = [], scale = 1, depth = 1;
  let baseAz = -0.32;
  // On a wide screen time runs left to right and the days lie one behind the other. On a phone that makes the names
  // too small to read, so there it shows one day at a time, with time running down the screen.
  let tall = false, shown = 0, LONG = 12, TILE = 0.72;
  controls.addEventListener('start', () => (touched = true));
  scene.add(ground);

  const threadMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const cloth = ribbons(threadMat, 90000), arches = ribbons(threadMat, 60000), glow = ribbons(glowMat, 60000);
  arches.mesh.renderOrder = 4; glow.mesh.renderOrder = 3; cloth.mesh.renderOrder = 1;

  // Flat ribbons, rebuilt whenever something moves. One mesh for all of them keeps it to three draw calls.
  function ribbons(material, room) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(room * 3), col = new Float32Array(room * 4), idx = new Uint32Array(room * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1).setUsage(THREE.DynamicDrawUsage));
    const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; scene.add(mesh);
    let v = 0, n = 0, open = false;
    return {
      mesh,
      start() { v = 0; n = 0; open = false; },
      cut() { open = false; },
      // a point of the ribbon with its half-width vector (wx, wz), colour and strength
      add(x, y, z, wx, wz, c, a) {
        if (v + 2 > room || n + 6 > room * 3) return;
        pos.set([x - wx, y, z - wz, x + wx, y, z + wz], v * 3);
        col.set([c.r, c.g, c.b, a, c.r, c.g, c.b, a], v * 4);
        if (open) { idx.set([v - 2, v - 1, v, v - 1, v + 1, v], n); n += 6; }
        v += 2; open = true;
      },
      end() {
        g.setDrawRange(0, n);
        g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.index.needsUpdate = true;
      },
    };
  }

  // Words are drawn once into one picture and laid flat on the cloth.
  function wordSheet(words, cols, w, h, size, narrow = '') {
    const c = makeCanvas(); c.width = cols * w; c.height = Math.ceil(words.length / cols) * h || h;
    const g = c.getContext('2d'); g.textBaseline = 'middle';
    words.forEach((o, i) => {
      const x = (i % cols) * w, y = Math.floor(i / cols) * h, wide = Math.min(w, o.wide || w) - 14, high = Math.min(h, o.high || h);
      g.fillStyle = o.colour; g.textAlign = o.align || 'left';
      let s = size, lines = [];
      for (; s >= size * 0.5; s -= 2) {
        g.font = `650 ${narrow}${s}px "${font}", sans-serif`;
        lines = wrap(g, o.text, wide);
        if (lines.length * s * 0.98 <= high - 4 && lines.every((l) => g.measureText(l).width <= wide)) break;
      }
      lines = lines.slice(0, Math.max(1, Math.floor((high - 2) / (s * 0.98))));
      lines.forEach((l, k) => {
        while (l.length > 2 && g.measureText(l).width > wide) l = l.slice(0, -2) + '…';
        g.fillText(l, x + (o.align === 'right' ? w - 7 : o.align === 'center' ? w / 2 : 7), y + high / 2 + (k - (lines.length - 1) / 2) * s * 0.98);
      });
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    return (i, sx, sz) => {
      const geo = new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2), uv = geo.attributes.uv, x = (i % cols) * w, y = Math.floor(i / cols) * h;
      const u0 = x / c.width, v1 = 1 - y / c.height, du = (w * Math.min(1, (words[i].wide || w) / w)) / c.width, dv = Math.min(h, words[i].high || h) / c.height;
      if (tall) geo.rotateY(Math.PI / 2); // the words face someone looking along the day
      for (let k = 0; k < 4; k++) uv.setXY(k, u0 + uv.getX(k) * du, v1 - (1 - uv.getY(k)) * dv);
      return new THREE.Mesh(geo, m);
    };
  }
  function wrap(g, text, wide) {
    const out = []; let line = '';
    for (const w of text.split(' ')) { const next = line ? line + ' ' + w : w; if (line && g.measureText(next).width > wide) { out.push(line); line = w; } else line = next; }
    out.push(line); return out;
  }

  const laneZ = (d, v) => (tall ? (fest.venues.length - 1 - v) * LANE : d * (fest.venues.length * LANE + DAYGAP) + v * LANE) - (depth - LANE) / 2;
  const placeX = (d, t) => (t - fest.days[d].start) * scale - LONG / 2;

  function setFest(next) {
    fest = next;
    ground.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } });
    scene.remove(ground); ground = new THREE.Group(); scene.add(ground);
    if (tiles) { scene.remove(tiles); tiles.geometry.dispose(); tiles.material.dispose(); }
    labels.forEach((l) => { scene.remove(l); l.geometry.dispose(); l.material.map?.dispose(); l.material.dispose(); });
    shown = Math.min(shown, fest.days.length - 1);
    const longest = tall ? fest.days[shown].end - fest.days[shown].start : Math.max(...fest.days.map((d) => d.end - d.start));
    LONG = tall ? Math.max(5, fest.venues.length * 1.5) : 12; TILE = tall ? 0.9 : 0.72;
    scale = LONG / longest; depth = tall ? fest.venues.length * LANE : fest.days.length * (fest.venues.length * LANE + DAYGAP) - DAYGAP;

    const flat = (w, d, c) => new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: c }));
    const lines = [], words = [], heads = [];
    fest.days.forEach((day, d) => {
      if (tall && d !== shown) return;
      const len = (day.end - day.start) * scale;
      fest.venues.forEach((venue, v) => {
        const s = flat(len, LANE * 0.94, STRIP); s.position.set(placeX(d, day.start) + len / 2, -0.012, laneZ(d, v)); ground.add(s);
        (venue.shut || []).filter((x) => x.day === d && x.from < day.end).forEach((x) => {
          const w = (day.end - Math.max(day.start, x.from)) * scale, q = flat(w, LANE * 0.94, '#0f112b');
          q.position.set(placeX(d, day.end) - w / 2, -0.006, laneZ(d, v)); ground.add(q);
          for (let k = 0.1; k < w; k += 0.22) lines.push(new THREE.Vector3(placeX(d, day.end) - k, 0, laneZ(d, v) - 0.45), new THREE.Vector3(placeX(d, day.end) - Math.min(w, k + 0.3), 0, laneZ(d, v) + 0.45));
        });
        if (tall) heads.push({ text: venue.name, colour: '#c9cdf5', align: 'center', at: [-LONG / 2 - 0.34, laneZ(d, v)], size: [0.98, 0.56] });
        else words.push({ text: venue.name, colour: '#c9cdf5', align: 'right', at: [-LONG / 2 - 1.3, laneZ(d, v) - 0.2], size: [2.3, 0.575] });
      });
      const z0 = laneZ(d, 0) - LANE / 2, z1 = laneZ(d, fest.venues.length - 1) + LANE / 2;
      for (let t = Math.ceil(day.start / 60) * 60; t <= day.end; t += 60) lines.push(new THREE.Vector3(placeX(d, t), 0, z0), new THREE.Vector3(placeX(d, t), 0, z1 + 0.12));
      const every = longest > 720 && !tall ? 180 : 120;
      if (tall) for (let t = Math.ceil(day.start / 60) * 60; t < day.end; t += 60) words.push({ text: clock(t), colour: '#a4aaec', align: 'right', at: [placeX(d, t) + 0.05, depth / 2 + 0.44], size: [0.76, 0.19] });
      else for (let t = Math.ceil(day.start / 60) * 60; t < day.end; t += every) words.push({ text: clock(t), colour: '#8f96dc', align: 'center', at: [placeX(d, t), z1 + 0.34], size: [1.7, 0.425] });
      if (!tall) words.push({ text: day.name, colour: '#ffffff', align: 'right', at: [-LONG / 2 - 1.3, z0 - 0.42], size: [2.3, 0.575] });
    });
    ground.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: LINE })));
    const lay = (list, make) => list.forEach((o, i) => { const m = make(i, ...o.size); m.position.set(o.at[0], 0.01, o.at[1]); ground.add(m); });
    lay(words, wordSheet(words, 4, 320, 80, tall ? 72 : 50));
    if (heads.length) lay(heads, wordSheet(heads, 4, 280, 160, 58, 'condensed '));

    // Events are coloured by type when there is one, otherwise by where they stand in the list.
    const types = [...new Set(fest.events.map((e) => e.type).filter(Boolean))];
    colour = fest.events.map((e, i) => new THREE.Color(DYES[(e.type ? types.indexOf(e.type) : i) % DYES.length]));
    tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), fest.events.length);
    tiles.frustumCulled = false; tiles.renderOrder = 2; scene.add(tiles);
    const small = fest.events.length > 64;
    const [cw, ch, size, cols] = tall ? (small ? [128, 128, 34, 16] : [256, 256, 66, 8]) : small ? [256, 88, 34, 8] : [512, 176, 68, 4];
    const across = TILE * 0.94, along = (e) => e.mins * scale * 0.94;
    const words2 = fest.events.map((e) => ({ text: e.name, colour: '#191a33', ...(tall ? { high: Math.min(ch, (along(e) / across) * cw), align: 'center' } : { wide: Math.min(cw, (along(e) / across) * ch) }) }));
    const name = wordSheet(words2, cols, cw, ch, size, tall ? 'condensed ' : '');
    labels = fest.events.map((e, i) => { const l = tall ? name(i, across, Math.min(along(e), (ch / cw) * across)) : name(i, Math.min(along(e), (cw / ch) * across), across); l.renderOrder = 2; scene.add(l); return l; });

    // Where in the width of an event each person's thread runs, so that the threads lie side by side.
    const count = fest.events.map(() => 0), seat = fest.events.map(() => 0);
    fest.people.forEach((p) => p.events.forEach((e) => count[e]++));
    spread = fest.people.map((p, i) => {
      const o = { wave: ((i * 0.618) % 1), at: {} };
      p.events.forEach((e) => (o.at[e] = ((seat[e]++ + 0.5) / count[e] - 0.5) * TILE * 0.92));
      return o;
    });
    from = to = live = []; playing = null; focus = null; planned = null;
    home();
  }

  const spot = (p, e) => (p && !(tall && p.d !== shown) ? { x0: placeX(p.d, p.t), x1: placeX(p.d, p.t + fest.events[e].mins), z: laneZ(p.d, p.v), y: 0, d: p.d, on: 1 } : null);
  let planned = null;
  function setPlan(plan, { animate = false, seconds = 2.6 } = {}) {
    planned = plan; to = plan.map(spot);
    if (!animate || !live.length || still) { from = to; live = to.map((s) => s && { ...s }); playing = null; build(); return; }
    from = live.map((s) => s && { ...s });
    // Events set off one after another, so the eye can follow the tangle coming apart.
    const order = to.map((_, e) => e).sort((a, b) => (to[a]?.x0 ?? 0) - (to[b]?.x0 ?? 0)), late = [];
    order.forEach((e, i) => (late[e] = i / Math.max(1, order.length - 1)));
    playing = { t0: clockAt, ms: seconds * 1000, late };
  }
  function step(t) {
    const k = Math.min(1, (t - playing.t0) / playing.ms);
    live = to.map((b, e) => {
      const a = from[e];
      const q = ease(Math.max(0, Math.min(1, (k - playing.late[e] * 0.55) / 0.45)));
      if (!b) return null;
      if (!a) return q > 0 ? { ...b, y: (1 - q) * 1.6 } : null; // comes in from another day, from above
      const far = Math.hypot(a.x0 - b.x0, a.z - b.z) > 0.01;
      return { x0: a.x0 + (b.x0 - a.x0) * q, x1: a.x1 + (b.x1 - a.x1) * q, z: a.z + (b.z - a.z) * q, y: far ? Math.sin(Math.PI * q) * 0.9 : 0, d: q < 0.5 ? a.d : b.d, on: 1 };
    });
    if (k >= 1) { playing = null; live = to.map((s) => s && { ...s }); }
    build();
  }

  const M = new THREE.Matrix4(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), C = new THREE.Color(), red = new THREE.Color(RED), dark = new THREE.Color(STRIP);
  function build() {
    const inFocus = (i) => !focus || (focus.person !== undefined ? focus.person === i : focus.people ? focus.people.has(i) : fest.people[i].events.includes(focus.event));
    const litEvent = (e) => !focus || (focus.event !== undefined ? focus.event === e : focus.events ? focus.events.has(e) : true);
    live.forEach((s, e) => {
      if (!s) { tiles.setMatrixAt(e, M.makeScale(0, 0, 0)); labels[e].visible = false; return; }
      tiles.setMatrixAt(e, M.compose(V.set((s.x0 + s.x1) / 2, s.y + THICK / 2 + 0.03, s.z), Q, S.set(s.x1 - s.x0 - 0.05, THICK, TILE)));
      tiles.setColorAt(e, C.copy(colour[e]).lerp(dark, litEvent(e) ? 0 : 0.72));
      const l = labels[e]; l.visible = true;
      l.position.set(tall ? (s.x0 + s.x1) / 2 : s.x0 + 0.03 + l.geometry.parameters.width / 2, s.y + THICK + 0.034, s.z);
    });
    tiles.instanceMatrix.needsUpdate = true; if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;

    cloth.start(); arches.start(); glow.start();
    const gap = (fest.gap || 0) * scale, w = 0.0125, many = fest.people.length, skip = many > MAXTHREADS ? many / MAXTHREADS : 1;
    let next = 0;
    fest.people.forEach((p, i) => {
      const show = inFocus(i), list = p.events.filter((e) => live[e]).sort((a, b) => live[a].d - live[b].d || live[a].x0 - live[b].x0), me = spread[i];
      // All red arches are always drawn. With a very long list only some of the calm threads are.
      let clash = false;
      for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
        const A = live[list[a]], B = live[list[b]], g = Math.abs(A.z - B.z) > 0.3 ? gap : 0;
        if (A.d !== B.d) continue;
        const meet = Math.min(A.x1, B.x1) + g - Math.max(A.x0, B.x0);
        if (meet <= 1e-6) continue;
        clash = true;
        const grow = Math.min(1, 0.45 + meet / (45 * scale)), mid = Math.max(A.x0, B.x0) + (meet - g) * (0.12 + 0.76 * me.wave), x = Math.min(Math.max(mid, Math.max(A.x0, B.x0)), Math.max(A.x0, B.x0, Math.min(A.x1, B.x1)));
        const za = A.z + me.at[list[a]], zb = B.z + me.at[list[b]], high = (tall ? 0.6 : 1) * (0.45 + 0.42 * Math.abs(A.z - B.z) + 0.35 * me.wave) * grow, y0 = THICK + 0.04;
        const strong = show ? 1 : 0.05;
        arches.cut(); glow.cut();
        for (let k = 0; k <= 20; k++) {
          const u = k / 20, y = y0 + A.y * (1 - u) + B.y * u + 4 * high * u * (1 - u), z = za + (zb - za) * u;
          arches.add(x, y, z, 0.017, 0, red, 0.92 * strong);
          glow.add(x, y, z, 0.06, 0, red, 0.16 * strong);
        }
      }
      if (skip > 1 && !(focus && show)) { if (i < next) return; next += skip; }
      const a0 = show ? (focus ? 0.95 : clash ? 0.8 : 0.5) : 0.035, wide = focus && show && focus.person !== undefined ? w * 3 : w;
      let last = null;
      cloth.cut();
      const y = 0.012 + me.wave * 0.02;
      list.forEach((e) => {
        const s = live[e], z = s.z + me.at[e], c = colour[e];
        if (last !== null && live[last].d === s.d && s.x0 < live[last].x1 - 1e-6) return; // the arch already shows this one
        if (last === null || live[last].d !== s.d) {
          if (last !== null) tail(last);
          cloth.cut();
          cloth.add(s.x0 - 0.3, y, z, 0, wide, c, 0);
        } else {
          const L = live[last], za = L.z + me.at[last], dx = s.x0 - L.x1, cz = colour[last];
          for (let k = 1; k < 14; k++) {
            const u = k / 14, f = u * u * (3 - 2 * u), slope = ((z - za) * 6 * u * (1 - u)) / Math.max(dx, 0.02), n = Math.hypot(1, slope);
            cloth.add(L.x1 + dx * u, y + Math.sin(Math.PI * u) * (0.05 + 0.1 * me.wave), za + (z - za) * f, (-slope / n) * wide, wide / n, C.copy(cz).lerp(c, u), a0);
          }
        }
        cloth.add(s.x0, y + s.y, z, 0, wide, c, a0);
        cloth.add(s.x1, y + s.y, z, 0, wide, c, a0);
        last = e;
      });
      if (last !== null) tail(last);
      function tail(e) { const s = live[e]; cloth.add(s.x1 + 0.3, y, s.z + me.at[e], 0, wide, colour[e], 0); }
    });
    cloth.end(); arches.end(); glow.end();
  }

  // Pull back just far enough for the whole cloth to fit, whatever the shape of the screen.
  function home() {
    baseAz = tall ? Math.PI / 2 - 0.06 : -0.16;
    touched = false; zoom = 1; frame(baseAz, tall ? 0.5 : 0.8);
  }
  function frame(az, polar) {
    const target = new THREE.Vector3(-1.05, 0.2, 0.1), dir = new THREE.Vector3().setFromSphericalCoords(1, polar, az), box = [];
    const [x0, x1, z0, z1] = tall ? [-LONG / 2 - 0.62, LONG / 2 + 0.05, -depth / 2 - 0.05, depth / 2 + 0.62] : [-LONG / 2 - 2.4, LONG / 2 + 0.05, -depth / 2 - 0.55, depth / 2 + 0.6];
    for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [0, tall ? 0.3 : 0.7]) box.push(new THREE.Vector3(x, y, z));
    const look = (d) => {
      camera.position.copy(target).addScaledVector(dir, d); camera.lookAt(target); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
      const q = box.map((p) => p.clone().project(camera)), xs = q.map((p) => p.x), ys = q.map((p) => p.y);
      return { l: Math.min(...xs), r: Math.max(...xs), b: Math.min(...ys), t: Math.max(...ys) };
    };
    let hi = 180;
    for (let turn = 0; turn < 5; turn++) {
      let lo = 5; hi = 180;
      for (let i = 0; i < 22; i++) { const d = (lo + hi) / 2, e = look(d); if (e.r - e.l < 1.97 && e.t - e.b < 1.92) hi = d; else lo = d; }
      const e = look(hi), half = hi * Math.tan((camera.fov * Math.PI) / 360); // then slide until it sits in the middle
      target.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), ((e.l + e.r) / 2) * half * camera.aspect);
      target.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), ((e.b + e.t) / 2) * half);
    }
    camera.position.copy(target).addScaledVector(dir, hi / zoom); controls.target.copy(target); controls.update();
  }

  const ray = new THREE.Raycaster();
  return {
    setFest, setPlan, home,
    setFocus(f) { focus = f; if (live.length && !playing) build(); },
    zoomBy(k) { const z = Math.min(3.2, Math.max(0.7, zoom * k)); camera.position.sub(controls.target).multiplyScalar(zoom / z).add(controls.target); zoom = z; touched = true; },
    turnBy(a) { touched = true; const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); s.theta += a; camera.position.setFromSpherical(s).add(controls.target); },
    // One day at a time on a phone. Says which day is on show, or null when all of them are.
    day: () => (tall ? shown : null),
    showDay(d) { if (!tall || d === shown) return; shown = d; const p = planned, f = focus; setFest(fest); focus = f; if (p) setPlan(p); },
    resize(w, h, ratio = 1) { W = w; H = h; const was = tall; tall = w < 620; if (fest && was !== tall) { const p = planned, f = focus; setFest(fest); focus = f; if (p) setPlan(p); } renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (fest && !touched) home(); },
    render(t = 0) {
      clockAt = t;
      if (playing) step(t);
      if (!touched && !still && fest) { // a slow sway, until someone takes hold of it
        const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); s.theta = baseAz + Math.sin(t / 5200) * (tall ? 0.045 : 0.06); camera.position.setFromSpherical(s).add(controls.target);
      }
      controls.update(); renderer.render(scene, camera);
    },
    pick(x, y) { // x and y from -1 to 1
      ray.setFromCamera(new THREE.Vector2(x, y), camera); tiles.computeBoundingSphere(); const hit = ray.intersectObject(tiles)[0]; return hit ? hit.instanceId : -1;
    },
    busy: () => !!playing,
  };
}
