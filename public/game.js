// Street Race client: 3D city, car physics, online races.
(() => {
const $ = id => document.getElementById(id);
const touch = matchMedia('(pointer:coarse)').matches;
if (touch) document.body.classList.add('touch');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const PAINTS = ['#e8401c', '#1f6fd1', '#f2b632', '#f1f1f4', '#1d1f24', '#2fae5b', '#8a3fd1', '#13a3a8'];
const fmt = ms => { if (ms == null) return 'DNF'; const m = Math.floor(ms / 60000), s = (ms % 60000) / 1000; return m + ':' + s.toFixed(3).padStart(6, '0'); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

let myColor = PAINTS.includes(store.get('sr-color2')) ? store.get('sr-color2') : PAINTS[0];
$('name').value = store.get('sr-name') || '';
$('paint').innerHTML = PAINTS.map(c => `<button style="background:${c}" aria-label="Paint ${c}" aria-pressed="${c === myColor}" data-c="${c}"></button>`).join('');
const qcode = new URLSearchParams(location.search).get('room');
if (qcode) $('code').value = qcode.toUpperCase().slice(0, 4);

if (!window.THREE) { $('create').textContent = 'Could not load the 3D engine'; return; }

// ================= renderer, sky, sun =================
const canvas = $('c');
const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
R.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 2)); R.setSize(innerWidth, innerHeight);
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = .55;
R.outputEncoding = THREE.sRGBEncoding;
const scene = new THREE.Scene();
const HAZE = 0xd8b996;
scene.background = new THREE.Color(HAZE);
scene.fog = new THREE.Fog(HAZE, 140, 560);
const cam = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .1, 900);

const SUN = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 24), THREE.MathUtils.degToRad(215));
function makeSky() { const s = new THREE.Sky(); s.scale.setScalar(800); const u = s.material.uniforms; u.turbidity.value = 7; u.rayleigh.value = 1.4; u.mieCoefficient.value = .007; u.mieDirectionalG.value = .86; u.sunPosition.value.copy(SUN); return s; }
let sky = null;
const pm = new THREE.PMREMGenerator(R);
if (THREE.Sky) {
  sky = makeSky(); scene.add(sky);
  const ss = new THREE.Scene(); ss.add(makeSky());
  scene.environment = pm.fromScene(ss).texture;
}
scene.add(new THREE.HemisphereLight(0xc4d8ff, 0x7a6450, 1.15));
const sunL = new THREE.DirectionalLight(0xffd2a0, 3.4);
sunL.castShadow = true;
const SM = touch ? 1024 : 2048; sunL.shadow.mapSize.set(SM, SM);
Object.assign(sunL.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 1, far: 600 });
sunL.shadow.camera.updateProjectionMatrix();
sunL.shadow.bias = -.0004; sunL.shadow.normalBias = .06;
scene.add(sunL, sunL.target);

// same seed for every player, so everyone races in the same city
let seed = 20261213;
const rng = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rnd = (a, b) => a + rng() * (b - a);
const pick = a => a[rng() * a.length | 0];

function cv(w, h, f, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; }
const rep = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
function noise(g, w, h, n, a) { for (let i = 0; i < n; i++) { const v = Math.random() * 255 | 0; g.fillStyle = `rgba(${v},${v},${v},${a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); } }
const softT = cv(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.4, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }, false);

// building facades: 128px = 8 m of wall, 4 x 4 windows
function facade(wall, glass, frame, kind) {
  return rep(cv(128, 128, g => {
    g.fillStyle = wall; g.fillRect(0, 0, 128, 128); noise(g, 128, 128, 700, .06);
    if (kind === 'tower') {
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const gr = g.createLinearGradient(0, j * 32, 0, j * 32 + 32); const k = .75 + Math.random() * .4; gr.addColorStop(0, shade(glass, 1.5 * k)); gr.addColorStop(1, shade(glass, .8 * k)); g.fillStyle = gr; g.fillRect(i * 32 + 1, j * 32 + 1, 30, 30); }
      g.fillStyle = frame; for (let i = 0; i <= 4; i++) { g.fillRect(i * 32 - 1, 0, 2, 128); g.fillRect(0, i * 32 - 1, 128, 3); }
      return;
    }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x = i * 32 + 6, y = j * 32 + 6, k = .7 + Math.random() * .55;
      const gr = g.createLinearGradient(0, y, 0, y + 19); gr.addColorStop(0, shade(glass, 1.6 * k)); gr.addColorStop(1, shade(glass, .7 * k));
      g.fillStyle = frame; g.fillRect(x - 2, y - 2, 24, 23);
      g.fillStyle = gr; g.fillRect(x, y, 20, 19);
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + 10, y, 1, 19);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x - 3, y + 21, 26, 3);
    }
  }));
}
function shade(hex, k) { const n = parseInt(hex.slice(1), 16); const f = v => Math.max(0, Math.min(255, v * k | 0)); return `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`; }
const FACADES = [
  ['#cdb99c', '#4a6a86', '#e6dccb', 'win', .85, 0], ['#a4573f', '#3e5568', '#d8cbb8', 'win', .9, 0], ['#e2ded6', '#55758f', '#bfb8ad', 'win', .8, 0],
  ['#8c96a0', '#3d5873', '#5e666e', 'win', .75, .1], ['#d6bf88', '#4c6b7d', '#efe4c7', 'win', .85, 0], ['#6d8fa8', '#7fa7c4', '#40505e', 'tower', .25, .7],
  ['#4f6170', '#5d86a6', '#2f3a44', 'tower', .25, .7], ['#b87a5a', '#3a5266', '#e8d8c0', 'win', .9, 0],
];
const bMats = FACADES.map(([w, gl, fr, kind, rough, metal]) => new THREE.MeshStandardMaterial({ map: facade(w, gl, fr, kind), roughness: rough, metalness: metal, envMapIntensity: kind === 'tower' ? 1.2 : .5 }));

function merge(gs) { gs = gs.map(g => { if (!g.index) { const c = g.attributes.position.count, ix = []; for (let i = 0; i < c; i++) ix.push(i); g.setIndex(ix); } return g; }); let n = 0, ni = 0; gs.forEach(g => { n += g.attributes.position.count; ni += g.index.count; }); const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Uint32Array(ni); let o = 0, oi = 0; gs.forEach(g => { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uv.set(g.attributes.uv.array, o * 2); const ia = g.index.array; for (let i = 0; i < ia.length; i++) idx[oi + i] = ia[i] + o; o += g.attributes.position.count; oi += ia.length; }); const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); m.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); m.setIndex(new THREE.BufferAttribute(idx, 1)); return m; }
// box with world-scaled UVs (tile metres per texture repeat); roof=false points the top at a plain wall pixel
function tBox(w, h, d, tile, roof) { const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv; const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; if (!roof && (f == 2 || f == 3)) uv.setXY(i, .01, .99); else uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile); } return g; }
function plane(w, h, x, y, z, rx, ry) { const g = new THREE.PlaneGeometry(w, h); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; }
const seenMats = new WeakSet();
function linearize(root) { root.traverse(o => { const ms = o.material ? [].concat(o.material) : []; for (const m of ms) { if (seenMats.has(m)) continue; seenMats.add(m); if (m.color && !m.map) m.color.convertSRGBToLinear(); if (m.emissive && !m.emissiveMap) m.emissive.convertSRGBToLinear(); } }); }
const mm = (gs, mat, opt = {}) => { if (!gs.length) return null; const m = new THREE.Mesh(merge(gs), mat); m.castShadow = !!opt.cast; m.receiveShadow = opt.recv !== false; scene.add(m); return m; };

// ================= city =================
const N = 8, P = 56, B = 40, H = N * P / 2, LIM = (N / 2 + .5) * P;
const asphalt = rep(cv(256, 256, g => { g.fillStyle = '#4a4a4e'; g.fillRect(0, 0, 256, 256); noise(g, 256, 256, 9000, .09); for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(20,20,24,${.05 + Math.random() * .08})`; g.beginPath(); g.ellipse(Math.random() * 256, Math.random() * 256, 20 + Math.random() * 50, 8 + Math.random() * 20, Math.random() * 3, 0, 7); g.fill(); } }));
asphalt.repeat.set(1400 / 10, 1400 / 10);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ map: asphalt, roughness: .92, metalness: 0, envMapIntensity: .3 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const pave = rep(cv(128, 128, g => { g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, 128, 128); noise(g, 128, 128, 1500, .08); g.strokeStyle = 'rgba(70,64,58,.45)'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, 128); g.stroke(); g.beginPath(); g.moveTo(0, i * 32); g.lineTo(128, i * 32); g.stroke(); } }));
const grassT = rep(cv(128, 128, g => { g.fillStyle = '#5f8a3a'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${40 + Math.random() * 60 | 0},${90 + Math.random() * 70 | 0},${20 + Math.random() * 30 | 0},.5)`; g.fillRect(Math.random() * 128, Math.random() * 128, 1, 2 + Math.random() * 2); } }));

const ADS = [['RIDGE TIRES', '#e8452c', '#fff'], ['NOVA FUEL', '#1f6fd1', '#fff'], ['KITO NOODLES', '#f2b632', '#222'], ['APEX MOTORS', '#222', '#f2b632'], ['BLUE LINE', '#13a3a8', '#fff'], ['VOLT COLA', '#c81d4e', '#fff']];
const adMats = ADS.map(([t, bg, fg]) => new THREE.MeshStandardMaterial({ roughness: .6, map: cv(256, 96, g => { g.fillStyle = bg; g.fillRect(0, 0, 256, 96); g.fillStyle = fg; g.fillRect(8, 8, 240, 4); g.fillRect(8, 84, 240, 4); g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 128, 50, 236); }) }));
const bG = bMats.map(() => []), walk = [], grass = [], roofs = [], poles = [], trunks = [], leaves = [], marks = [], adG = ADS.map(() => []), posts = [];
function building(x, z, w, h, d) {
  const g = tBox(w, h, d, 8, false); g.translate(x, .25 + h / 2, z); bG[rng() * bMats.length | 0].push(g);
  const top = .25 + h;
  const p = tBox(w + .6, .7, d + .6, 4, true); p.translate(x, top + .35, z); roofs.push(p); // parapet cap
  for (let i = 0, n = rng() * 3 | 0; i < n; i++) { const s = rnd(2, 4), b = tBox(s, rnd(1.2, 2.5), s, 4, true); b.translate(x + rnd(-w / 3, w / 3), top + 1.2, z + rnd(-d / 3, d / 3)); roofs.push(b); }
  return top;
}
function tree(x, z, s) {
  const t = new THREE.CylinderGeometry(.16 * s, .24 * s, 3 * s, 6); t.translate(x, .25 + 1.5 * s, z); trunks.push(t);
  for (const [ox, oy, oz, r] of [[0, 3.8, 0, 1.9], [.7, 3.2, .3, 1.3], [-.6, 3.4, -.4, 1.4]]) { const l = new THREE.IcosahedronGeometry(r * s, 1); l.translate(x + ox * s, .25 + oy * s, z + oz * s); leaves.push(l); }
}
function billboard(x, z, top, face) {
  const k = rng() * ADS.length | 0, g = plane(10, 3.8, 0, 0, 0, 0, face);
  g.translate(x, top + 4.2, z); adG[k].push(g);
  const back = tBox(10.2, 4, .25, 4, true); back.rotateY(face); back.translate(x - Math.sin(face) * .15, top + 4.2, z - Math.cos(face) * .15); posts.push(back);
  for (const o of [-3.5, 3.5]) { const p = new THREE.BoxGeometry(.25, 2.4, .25); p.translate(x + Math.cos(face) * o - Math.sin(face) * .3, top + 1.2, z - Math.sin(face) * o - Math.cos(face) * .3); posts.push(p); }
}
for (let i = -1; i <= N; i++) for (let j = -1; j <= N; j++) {
  const cx = (i - (N - 1) / 2) * P, cz = (j - (N - 1) / 2) * P;
  const s = tBox(B, .25, B, 4, true); s.translate(cx, .125, cz); walk.push(s);
  const outer = i < 0 || j < 0 || i >= N || j >= N, dc = Math.hypot(cx, cz) / H;
  if (outer) { building(cx, cz, rnd(30, 36), rnd(25, 90), rnd(30, 36)); continue; }
  const r = rng();
  if (r < .09) { // park
    const gp = tBox(B - 4, .1, B - 4, 6, true); gp.translate(cx, .3, cz); grass.push(gp);
    for (let k = 0; k < 14; k++) tree(cx + rnd(-15, 15), cz + rnd(-15, 15), rnd(1, 1.5));
    continue;
  }
  if (r < .25) { building(cx, cz, rnd(28, 32), rnd(70, 130) * (1.3 - dc * .55), rnd(28, 32)); }
  else for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = rnd(11, 16), d = rnd(11, 16), h = Math.max(9, rnd(9, 60) * (1.2 - dc * .6)), bx = cx + sx * 9.5, bz = cz + sz * 9.5;
    const top = building(bx, bz, w, h, d);
    if (h < 40 && rng() < .22) rng() < .5 ? billboard(bx, bz + sz * (d / 2 - 1), top, sz > 0 ? 0 : Math.PI) : billboard(bx + sx * (w / 2 - 1), bz, top, sx > 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  if (rng() < .6) for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let t = -1; t <= 1; t++) if (rng() < .7) tree(cx + (ax ? ax * 18.6 : t * 12), cz + (az ? az * 18.6 : t * 12), rnd(.8, 1.1));
}
for (let k = -N / 2; k <= N / 2; k++) for (let m = -N / 2; m <= N / 2; m++) {
  const x = k * P, z = m * P;
  const p = new THREE.CylinderGeometry(.12, .16, 7, 6); p.translate(x + 9, 3.5, z + 9); poles.push(p);
  const a = new THREE.BoxGeometry(2.2, .12, .12); a.rotateY(-Math.PI / 4); a.translate(x + 8.3, 6.95, z + 8.3); poles.push(a);
  const h = new THREE.BoxGeometry(.7, .18, .7); h.translate(x + 7.7, 6.85, z + 7.7); poles.push(h);
  for (const [ox, oz, rot] of [[0, -10.5, 0], [0, 10.5, 0], [-10.5, 0, 1], [10.5, 0, 1]]) for (let t = -3; t <= 3; t++) {
    if (Math.abs(x) > H - 1 && ox * Math.sign(x) > 0 || Math.abs(z) > H - 1 && oz * Math.sign(z) > 0) continue;
    marks.push(rot ? plane(4, .7, x + ox, .02, z + oz + t * 1.9, -Math.PI / 2) : plane(.7, 4, x + ox + t * 1.9, .02, z + oz, -Math.PI / 2));
  }
  for (let t = 0; t < 7; t++) { const o = 11 + t * 6.1; if (m < N / 2) marks.push(plane(.22, 3, x, .02, z + o, -Math.PI / 2)); if (k < N / 2) marks.push(plane(3, .22, x + o, .02, z, -Math.PI / 2)); }
}
bG.forEach((g, i) => mm(g, bMats[i], { cast: true }));
mm(walk, new THREE.MeshStandardMaterial({ map: pave, roughness: .9 }));
mm(grass, new THREE.MeshStandardMaterial({ map: grassT, roughness: 1 }));
mm(roofs, new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: .9 }), { cast: true });
mm(poles, new THREE.MeshStandardMaterial({ color: 0x3a3d44, roughness: .45, metalness: .7 }), { cast: true });
mm(trunks, new THREE.MeshStandardMaterial({ color: 0x5a4130, roughness: 1 }), { cast: true });
mm(leaves, new THREE.MeshStandardMaterial({ color: 0x4f7d2e, roughness: .9, flatShading: true }), { cast: true });
mm(posts, new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: .6, metalness: .5 }), { cast: true });
adG.forEach((g, i) => mm(g, adMats[i]));
mm(marks, new THREE.MeshStandardMaterial({ color: 0xe9e5d8, roughness: .7 }));

linearize(scene);
// ================= tracks =================
const TRACKS = {
  circuit: { name: 'Circuit', loop: true, laps: 3, pts: [[0, 3], [0, -2], [3, -2], [3, 1], [1, 1], [1, 3]] },
  sprint: { name: 'City sprint', loop: false, laps: 1, pts: [[-4, 3], [-4, 0], [-1, 0], [-1, -3], [2, -3], [2, -1], [4, -1], [4, -4]] },
};
for (const t of Object.values(TRACKS)) {
  t.cps = t.pts.map(([k, m]) => [k * P, m * P]);
  t.total = t.loop ? t.laps * t.cps.length : t.cps.length - 1;
}
// checkpoint gate: orange arch with a light curtain
const gate = new THREE.Group(); scene.add(gate);
const gateMat = new THREE.MeshStandardMaterial({ color: 0xff6a1f, emissive: 0xff5a10, emissiveIntensity: .6, roughness: .4 });
const stripeT = rep(cv(64, 64, g => { g.fillStyle = '#ff6a1f'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; for (let i = -64; i < 64; i += 32) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 16, 64); g.lineTo(i + 80, 0); g.lineTo(i + 64, 0); g.fill(); } }));
const postMat = new THREE.MeshStandardMaterial({ map: stripeT, roughness: .5 });
[-8.6, 8.6].forEach(x => { const p = new THREE.Mesh(new THREE.BoxGeometry(.6, 8, .6), postMat); p.position.set(x, 4, 0); p.castShadow = true; gate.add(p); });
const gateBar = new THREE.Mesh(new THREE.BoxGeometry(17.8, 1.1, .5), gateMat); gateBar.position.y = 8; gateBar.castShadow = true; gate.add(gateBar);
const curtain = new THREE.Mesh(new THREE.PlaneGeometry(16.6, 7.4), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: .18, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
curtain.position.y = 3.8; gate.add(curtain);
const checkerT = cv(128, 32, g => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#151515' : '#f2f2f2'; g.fillRect(i * 8, j * 8, 8, 8); } });
const lineGroup = new THREE.Group(); scene.add(lineGroup);
const lineMesh = new THREE.Mesh(new THREE.PlaneGeometry(16, 3), new THREE.MeshStandardMaterial({ map: checkerT, roughness: .7 }));
lineMesh.rotation.x = -Math.PI / 2; lineMesh.position.y = .025; lineMesh.receiveShadow = true; lineGroup.add(lineMesh);
function placeGate(obj, track, i) {
  const c = track.cps[i], prev = track.cps[(i - 1 + track.cps.length) % track.cps.length];
  const nx = track.loop || i > 0 ? c[0] - prev[0] : track.cps[1][0] - c[0], nz = track.loop || i > 0 ? c[1] - prev[1] : track.cps[1][1] - c[1];
  obj.position.set(c[0], 0, c[1]); obj.rotation.y = Math.atan2(nx, nz);
}
linearize(gate); linearize(lineGroup);
function showLine(track) {
  const i = track.loop ? 0 : track.cps.length - 1, c = track.cps[i], o = track.loop ? track.cps[1] : track.cps[i - 1];
  lineGroup.position.set(c[0], 0, c[1]); lineGroup.rotation.y = Math.atan2(o[0] - c[0], o[1] - c[1]);
}

// ================= cars =================
function shp(f) { const s = new THREE.Shape(); f(s); return s; }
function ext(shape, w, b) { const g = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 4, steps: 1, curveSegments: 10 }); g.rotateY(-Math.PI / 2); g.translate(w / 2, 0, 0); return g; }
// side profile, front of the car at -z
const BODY = ext(shp(s => { s.moveTo(-2.22, .3); s.lineTo(-2.32, .5); s.quadraticCurveTo(-2.36, .74, -2.0, .8); s.lineTo(-1.05, .95); s.lineTo(1.55, 1.0); s.quadraticCurveTo(2.22, 1.02, 2.3, .86); s.lineTo(2.34, .55); s.quadraticCurveTo(2.33, .3, 2.1, .3); s.lineTo(-2.22, .3); }), 1.72, .1);
const CABIN = ext(shp(s => { s.moveTo(-1.08, .93); s.quadraticCurveTo(-.5, 1.3, -.05, 1.34); s.lineTo(.75, 1.34); s.quadraticCurveTo(1.45, 1.3, 1.9, .99); s.lineTo(-1.08, .93); }), 1.42, .08);
const glass = new THREE.MeshPhysicalMaterial({ color: 0x0c1016, roughness: .05, metalness: .2, clearcoat: 1, envMapIntensity: 1.6 });
const tyre = new THREE.MeshStandardMaterial({ color: 0x151517, roughness: .85 });
const rim = new THREE.MeshStandardMaterial({ color: 0xc9ccd4, roughness: .2, metalness: 1 });
const trim = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: .45, metalness: .3 });
const chrome = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: .1, metalness: 1 });
const TY = new THREE.CylinderGeometry(.37, .37, .3, 24); TY.rotateZ(Math.PI / 2);
const RI = new THREE.CylinderGeometry(.25, .25, .31, 20); RI.rotateZ(Math.PI / 2);
const HUB = new THREE.CylinderGeometry(.07, .07, .33, 8); HUB.rotateZ(Math.PI / 2);
const SPOKE = new THREE.BoxGeometry(.32, .05, .44);
const blobT = cv(64, 64, g => { const r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.65)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }, false);
const blobM = new THREE.MeshBasicMaterial({ map: blobT, transparent: true, depthWrite: false });
const box = (w, h, d, mat, x, y, z, par) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; par.add(m); return m; };
const headM = new THREE.MeshStandardMaterial({ color: 0xf4f6ff, emissive: 0xfff8e8, emissiveIntensity: .7, roughness: .1, metalness: .3 });
function nameTag(text, color) {
  const t = cv(256, 64, g => { g.fillStyle = 'rgba(20,20,26,.72)'; g.beginPath(); g.roundRect ? g.roundRect(4, 8, 248, 48, 12) : g.rect(4, 8, 248, 48); g.fill(); g.fillStyle = color; g.fillRect(16, 24, 16, 16); g.fillStyle = '#fff'; g.font = 'bold 28px sans-serif'; g.textBaseline = 'middle'; g.fillText(text, 42, 33, 200); });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set(4, 1, 1); s.position.y = 2.7; s.renderOrder = 3; return s;
}
function makeCar(color, opts = {}) {
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: .32, metalness: .55, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.2 });
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; body.add(m); return m; };
  add(BODY, paint); add(CABIN, glass);
  box(1.86, .14, 2.3, trim, 0, .34, .05, body);          // side skirts
  box(1.75, .07, .5, trim, 0, .3, -2.15, body);          // front splitter
  box(1.6, .22, .35, trim, 0, .38, 2.2, body);           // diffuser
  box(1.3, .14, .05, trim, 0, .5, -2.36, body);          // grille
  box(1.75, .06, .36, paint, 0, 1.2, 2.05, body);        // wing
  box(.07, .2, .14, trim, -.6, 1.08, 2.05, body); box(.07, .2, .14, trim, .6, 1.08, 2.05, body);
  box(.12, .1, .2, paint, -.93, 1.05, -.75, body); box(.12, .1, .2, paint, .93, 1.05, -.75, body); // mirrors
  const ex = new THREE.CylinderGeometry(.06, .06, .2, 10); ex.rotateX(Math.PI / 2);
  for (const x of [-.35, .35]) { const e = new THREE.Mesh(ex, chrome); e.position.set(x, .36, 2.38); body.add(e); }
  box(.46, .1, .08, headM, -.6, .7, -2.3, body); box(.46, .1, .08, headM, .6, .7, -2.3, body);
  const tail = new THREE.MeshStandardMaterial({ color: 0x8a0a14, emissive: 0xff1020, emissiveIntensity: .5, roughness: .3 });
  box(.5, .08, .06, tail, -.6, .86, 2.34, body); box(.5, .08, .06, tail, .6, .86, 2.34, body);
  const wheels = [];
  for (const [x, z] of [[-.88, -1.42], [.88, -1.42], [-.88, 1.45], [.88, 1.45]]) {
    const piv = new THREE.Group(), spin = new THREE.Group(); piv.position.set(x, .37, z); piv.add(spin);
    const t = new THREE.Mesh(TY, tyre); t.castShadow = true; spin.add(t); spin.add(new THREE.Mesh(RI, rim)); spin.add(new THREE.Mesh(HUB, chrome));
    for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(SPOKE, chrome); sp.scale.set(1, 1, 1); sp.rotation.x = k * Math.PI * 2 / 5; spin.add(sp); }
    g.add(piv); wheels.push({ piv, spin, front: z < 0 });
  }
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.4), blobM); blob.rotation.x = -Math.PI / 2; blob.position.y = .03; g.add(blob);
  linearize(g); scene.add(g);
  const c = { g, body, wheels, tail, paint, x: 0, z: 0, h: 0, vx: 0, vz: 0, steer: 0, vf: 0, vl: 0, smokeT: 0 };
  if (opts.name) g.add(c.tag = nameTag(opts.name, color));
  c.dispose = () => scene.remove(g);
  return c;
}
const me = makeCar(myColor);

// ================= particles: tyre smoke and sparks =================
const parts = [];
const smokeM = () => new THREE.SpriteMaterial({ map: softT, color: 0xe8e4de, transparent: true, depthWrite: false, opacity: 0 });
for (let i = 0; i < 90; i++) { const s = new THREE.Sprite(smokeM()); s.visible = false; scene.add(s); parts.push({ s, life: 0, max: 1, vx: 0, vy: 0, vz: 0, kind: 0 }); }
const sparkM = new THREE.SpriteMaterial({ map: softT, color: 0xffb040, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
const sparks = [];
for (let i = 0; i < 40; i++) { const s = new THREE.Sprite(sparkM); s.visible = false; s.scale.setScalar(.35); scene.add(s); sparks.push({ s, life: 0, vx: 0, vy: 0, vz: 0 }); }
let pi = 0, si = 0;
function smoke(x, z, vx, vz) { const p = parts[pi++ % parts.length]; Object.assign(p, { life: 1.3, max: 1.3, vx: vx * .2 + (Math.random() - .5), vy: .6 + Math.random() * .6, vz: vz * .2 + (Math.random() - .5) }); p.s.position.set(x, .4, z); p.s.visible = true; }
function sparkBurst(x, z) { for (let i = 0; i < 14; i++) { const p = sparks[si++ % sparks.length]; Object.assign(p, { life: .35 + Math.random() * .25, vx: (Math.random() - .5) * 14, vy: 2 + Math.random() * 5, vz: (Math.random() - .5) * 14 }); p.s.position.set(x, .6, z); p.s.visible = true; } }
function carSmoke(c, dt) {
  const sp = Math.hypot(c.vx, c.vz);
  if (Math.abs(c.vl) > 4.5 && sp > 7) {
    c.smokeT -= dt;
    if (c.smokeT <= 0) { c.smokeT = .035; const rx = Math.cos(c.h), rz = -Math.sin(c.h), bx = Math.sin(c.h) * 1.45, bz = Math.cos(c.h) * 1.45; smoke(c.x + bx + rx * .9, c.z + bz + rz * .9, c.vx, c.vz); smoke(c.x + bx - rx * .9, c.z + bz - rz * .9, c.vx, c.vz); }
  }
}
function updateParticles(dt) {
  for (const p of parts) { if (p.life <= 0) continue; p.life -= dt; if (p.life <= 0) { p.s.visible = false; continue; } const k = p.life / p.max; p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt; p.s.scale.setScalar(1 + (1 - k) * 5); p.s.material.opacity = .4 * k; }
  for (const p of sparks) { if (p.life <= 0) continue; p.life -= dt; if (p.life <= 0) { p.s.visible = false; continue; } p.vy -= 20 * dt; p.s.position.x += p.vx * dt; p.s.position.y = Math.max(.05, p.s.position.y + p.vy * dt); p.s.position.z += p.vz * dt; }
}

addEventListener('resize', () => { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); R.setSize(innerWidth, innerHeight); });

// ================= input =================
const K = { up: 0, down: 0, left: 0, right: 0, drift: 0 };
const KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'drift' };
addEventListener('keydown', e => { if (KEYMAP[e.code] && document.activeElement.tagName !== 'INPUT') { K[KEYMAP[e.code]] = 1; e.preventDefault(); } });
addEventListener('keyup', e => { if (KEYMAP[e.code]) K[KEYMAP[e.code]] = 0; });
addEventListener('blur', () => { for (const k in K) K[k] = 0; });
document.querySelectorAll('#pad button').forEach(b => { const k = b.dataset.k, on = v => e => { e.preventDefault(); K[k] = v; b.classList.toggle('on', !!v); }; b.addEventListener('pointerdown', on(1)); ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, on(0))); });

// ================= physics =================
function collide(c) {
  const r = 1.4; let hit = 0;
  const bx = (Math.round(c.x / P - .5) + .5) * P, bz = (Math.round(c.z / P - .5) + .5) * P;
  if (Math.abs(bx) <= LIM + 1 && Math.abs(bz) <= LIM + 1) {
    const dx = c.x - bx, dz = c.z - bz, e = B / 2 + r;
    if (Math.abs(dx) < e && Math.abs(dz) < e) {
      if (e - Math.abs(dx) < e - Math.abs(dz)) { c.x = bx + Math.sign(dx) * e; hit = Math.abs(c.vx); c.vx *= -.3; c.vz *= .85; }
      else { c.z = bz + Math.sign(dz) * e; hit = Math.abs(c.vz); c.vz *= -.3; c.vx *= .85; }
    }
  }
  const L = H + 6.5;
  if (Math.abs(c.x) > L) { c.x = Math.sign(c.x) * L; hit = Math.abs(c.vx); c.vx *= -.3; }
  if (Math.abs(c.z) > L) { c.z = Math.sign(c.z) * L; hit = Math.abs(c.vz); c.vz *= -.3; }
  return hit;
}
const MAX = 62;
function step(c, inp, dt) {
  const fx = -Math.sin(c.h), fz = -Math.cos(c.h), rx = Math.cos(c.h), rz = -Math.sin(c.h);
  let vf = c.vx * fx + c.vz * fz, vl = c.vx * rx + c.vz * rz;
  if (inp.up) vf += (vf < MAX ? 21 * (1 - Math.max(0, vf) / (MAX * 1.15)) : 0) * dt;
  if (inp.down) vf -= (vf > .5 ? 34 : 9) * dt;
  vf = Math.max(-14, vf);
  vf -= vf * (inp.up || inp.down ? .05 : .35) * dt;
  vl *= Math.exp(-(inp.drift ? 1.3 : 8) * dt);
  if (inp.drift) vf -= vf * .3 * dt;
  const target = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
  c.steer += (target - c.steer) * Math.min(1, dt * 8);
  const sp = Math.abs(vf);
  c.h += c.steer * Math.min(1, sp / 7) * (2.3 - Math.min(1.25, sp / 45)) * (inp.drift ? 1.45 : 1) * Math.sign(vf) * dt;
  c.vx = fx * vf + rx * vl; c.vz = fz * vf + rz * vl;
  c.x += c.vx * dt; c.z += c.vz * dt; c.vf = vf; c.vl = vl;
  return collide(c);
}
function sync(c, dt) {
  c.g.position.set(c.x, 0, c.z); c.g.rotation.y = c.h;
  c.body.rotation.z = THREE.MathUtils.clamp(-c.vl * .012, -.07, .07);
  for (const w of c.wheels) { w.spin.rotation.x -= c.vf * dt / .37; if (w.front) w.piv.rotation.y = c.steer * .45; }
}

// ================= network =================
let ws = null, myId = null, roomCode = null, hostId = null, lobby = null, mode = 'circuit';
const remotes = new Map(); // id -> {car, s, at, name, color}
const send = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
function showScreen(id) { ['menu', 'lobby', 'results'].forEach(s => $(s).hidden = s !== id); }
function err(t) { $('err').textContent = t; }
function connect(first) {
  err('Connecting…');
  if (ws) { try { ws.onclose = null; ws.close(); } catch {} }
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => { err(''); send(first); };
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
  ws.onclose = () => { if (myId != null) { myId = null; endLocalRace(); showScreen('menu'); err('Lost connection to the server. Create or join again.'); } else err('Could not reach the server. Try again in a moment.'); };
}
function myName() { return ($('name').value.trim() || 'Driver').slice(0, 16); }
$('name').onchange = () => store.set('sr-name', $('name').value.trim());
$('paint').onclick = e => { const b = e.target.closest('button'); if (!b) return; myColor = b.dataset.c; store.set('sr-color2', myColor); me.paint.color.set(myColor).convertSRGBToLinear(); document.querySelectorAll('#paint button').forEach(x => x.setAttribute('aria-pressed', x === b)); };
$('create').onclick = () => connect({ t: 'create', name: myName(), color: myColor });
$('join').onclick = () => { const c = $('code').value.trim().toUpperCase(); if (c.length !== 4) return err('Enter the 4-letter race code.'); connect({ t: 'join', code: c, name: myName(), color: myColor }); };
$('code').onkeydown = e => { if (e.key === 'Enter') $('join').click(); };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('link').value); $('copy').textContent = 'Copied'; } catch { $('link').select(); $('copy').textContent = 'Press Ctrl+C'; } setTimeout(() => $('copy').textContent = 'Copy link', 1800); };
$('modes').onclick = e => { const b = e.target.closest('button'); if (b && myId === hostId) send({ t: 'mode', mode: b.dataset.m }); };
$('start').onclick = () => send({ t: 'start' });
$('back').onclick = () => { showScreen('lobby'); renderLobby(); };
$('quit').onclick = () => { if (ws) { ws.onclose = null; ws.close(); } myId = null; endLocalRace(); showScreen('menu'); err(''); };

function renderLobby() {
  if (!lobby) return;
  $('rcode').textContent = lobby.code;
  $('link').value = location.origin + '/?room=' + lobby.code;
  $('plist').innerHTML = lobby.players.map(p => `<li><i style="background:${esc(p.color)}"></i>${esc(p.name)}${p.id === myId ? ' (you)' : ''}<small>${p.id === lobby.host ? 'Host' : ''}</small></li>`).join('');
  const isHost = myId === lobby.host;
  document.querySelectorAll('#modes button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.m === lobby.mode); b.disabled = !isHost; });
  $('start').hidden = !isHost;
  $('wait').textContent = lobby.phase === 'race' ? 'A race is on. You will join the next one.' : isHost ? (lobby.players.length < 2 ? 'Send the link to your friends. You can also start alone to practise.' : 'Everyone in? Start the race.') : 'Waiting for the host to start the race…';
  if (!race.on) { mode = lobby.mode; showLine(TRACKS[mode]); placeOnGrid(me, TRACKS[mode], lobby.players.findIndex(p => p.id === myId)); }
}

function onMsg(m) {
  switch (m.t) {
    case 'welcome': myId = m.id; roomCode = m.code; history.replaceState(null, '', '/?room=' + m.code); showScreen('lobby'); break;
    case 'error': err(m.msg); break;
    case 'lobby': lobby = m; hostId = m.host; if (!$('lobby').hidden) renderLobby(); else if (!race.on && $('results').hidden) { showScreen('lobby'); renderLobby(); } break;
    case 'start': startRace(m); break;
    case 's': for (const [id, x, z, h, vx, vz, steer, prog] of m.s) { if (id === myId) continue; const r = remotes.get(id); if (r) { r.s = { x, z, h, vx, vz, steer, prog }; r.at = performance.now(); } } break;
    case 'finish': race.finishes[m.id] = m.time; { const p = lobby && lobby.players.find(q => q.id === m.id); feed(`${p ? p.name : 'A driver'} finished · ${fmt(m.time)}`); } break;
    case 'left': { const r = remotes.get(m.id); if (r) { feed(`${r.name} left`); r.car.dispose(); remotes.delete(m.id); } } break;
    case 'results': showResults(m.list); break;
  }
}
function feed(t) { const d = document.createElement('div'); d.textContent = t; $('feed').prepend(d); setTimeout(() => d.remove(), 5000); }

// ================= race =================
const race = { on: false, track: null, passed: 0, t0: 0, finished: false, finishes: {}, lastSend: 0 };
function placeOnGrid(c, track, slot) {
  slot = Math.max(0, slot);
  const a = track.cps[0], b = track.cps[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
  const row = slot >> 1, col = slot & 1 ? 1 : -1, back = 8 + row * 7;
  Object.assign(c, { x: a[0] - dx * back - dz * col * 3.2, z: a[1] - dz * back + dx * col * 3.2, h: Math.atan2(-dx, -dz), vx: 0, vz: 0, vf: 0, vl: 0, steer: 0 });
}
const nextIdx = () => { const t = race.track; return t.loop ? (race.passed + 1) % t.cps.length : race.passed + 1; };
function startRace(m) {
  const track = TRACKS[m.mode];
  for (const r of remotes.values()) r.car.dispose();
  remotes.clear();
  Object.assign(race, { on: true, track, passed: 0, finished: false, finishes: {}, t0: performance.now() + m.in });
  for (const k in K) K[k] = 0;
  placeOnGrid(me, track, m.slots[myId] ?? 0);
  for (const [ids, slot] of Object.entries(m.slots)) {
    const id = +ids; if (id === myId) continue;
    const p = lobby && lobby.players.find(q => q.id === id); if (!p) continue;
    const car = makeCar(p.color, { name: p.name });
    placeOnGrid(car, track, slot);
    remotes.set(id, { car, name: p.name, s: { x: car.x, z: car.z, h: car.h, vx: 0, vz: 0, steer: 0, prog: 0 }, at: performance.now() });
  }
  showLine(track); placeGate(gate, track, nextIdx()); gate.visible = true;
  ['menu', 'lobby', 'results'].forEach(s => $(s).hidden = true);
  $('hud').hidden = false; if (touch) $('pad').style.display = 'flex';
  camPos.set(me.x + Math.sin(me.h) * 9, 3.2, me.z + Math.cos(me.h) * 9);
}
function endLocalRace() {
  race.on = false; gate.visible = false; $('hud').hidden = true; $('pad').style.display = 'none'; $('big').innerHTML = '';
  for (const r of remotes.values()) r.car.dispose();
  remotes.clear();
}
function showResults(list) {
  if (!race.on) return;
  endLocalRace();
  $('rlist').innerHTML = list.map(r => `<li><i style="background:${esc(r.color)};width:14px;height:14px;border-radius:50%;flex:none"></i>${esc(r.name)}${r.id === myId ? ' (you)' : ''}<small>${fmt(r.time)}</small></li>`).join('');
  showScreen('results');
  if (lobby) placeOnGrid(me, TRACKS[lobby.mode], lobby.players.findIndex(p => p.id === myId));
}
const myProgress = () => { if (!race.on) return 0; const c = race.track.cps[nextIdx()] || race.track.cps[0]; return race.passed * 10000 - Math.hypot(c[0] - me.x, c[1] - me.z); };
function position() {
  const mine = race.finished ? 1e9 - race.finishes[myId] : myProgress();
  let pos = 1;
  for (const [id, r] of remotes) { const v = race.finishes[id] != null ? 1e9 - race.finishes[id] : r.s.prog; if (v > mine) pos++; }
  return [pos, remotes.size + 1];
}
const ord = n => n + (n % 10 == 1 && n % 100 != 11 ? 'st' : n % 10 == 2 && n % 100 != 12 ? 'nd' : n % 10 == 3 && n % 100 != 13 ? 'rd' : 'th');

// ================= minimap =================
const mc = $('map').getContext('2d'), mb = document.createElement('canvas'); mb.width = mb.height = 300;
const MS = 300 / ((H + 30) * 2), mx = v => (v + H + 30) * MS;
{ const g = mb.getContext('2d'); g.fillStyle = '#55524e'; g.fillRect(0, 0, 300, 300); g.fillStyle = '#26282d'; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const cx = (i - (N - 1) / 2) * P, cz = (j - (N - 1) / 2) * P; g.fillRect(mx(cx - 20), mx(cz - 20), B * MS, B * MS); } }
function drawMap() {
  mc.clearRect(0, 0, 300, 300); mc.drawImage(mb, 0, 0);
  const t = race.track; if (!t) return;
  mc.strokeStyle = 'rgba(255,106,31,.95)'; mc.lineWidth = 6; mc.lineJoin = 'round'; mc.beginPath();
  t.cps.forEach((c, i) => i ? mc.lineTo(mx(c[0]), mx(c[1])) : mc.moveTo(mx(c[0]), mx(c[1]))); if (t.loop) mc.closePath(); mc.stroke();
  if (!race.finished) { const n = t.cps[nextIdx()]; mc.fillStyle = '#ffd23d'; mc.beginPath(); mc.arc(mx(n[0]), mx(n[1]), 9, 0, 7); mc.fill(); }
  for (const r of remotes.values()) { mc.fillStyle = r.car.paint.color.getStyle(); mc.beginPath(); mc.arc(mx(r.car.x), mx(r.car.z), 7, 0, 7); mc.fill(); }
  mc.save(); mc.translate(mx(me.x), mx(me.z)); mc.rotate(-me.h); mc.fillStyle = '#fff'; mc.beginPath(); mc.moveTo(0, -13); mc.lineTo(9, 10); mc.lineTo(-9, 10); mc.fill(); mc.restore();
}

// ================= main loop =================
const camPos = new THREE.Vector3(0, 6, 200), look = new THREE.Vector3();
let last = performance.now(), time = 0, shake = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (t - last) / 1000); last = t; time += dt;
  const now = performance.now();
  if (race.on) {
    const left = race.t0 - now;
    const go = left <= 0;
    const hit = step(me, go ? K : {}, dt);
    if (hit > 7) { sparkBurst(me.x - Math.sin(me.h) * 2, me.z - Math.cos(me.h) * 2); shake = Math.min(1, hit / 25); }
    // bump into other cars
    for (const r of remotes.values()) { const dx = me.x - r.car.x, dz = me.z - r.car.z, d = Math.hypot(dx, dz); if (d < 3.4 && d > .01) { const nx = dx / d, nz = dz / d; me.x += nx * (3.4 - d); me.z += nz * (3.4 - d); const rv = (me.vx - r.s.vx) * nx + (me.vz - r.s.vz) * nz; if (rv < 0) { me.vx -= 1.3 * rv * nx; me.vz -= 1.3 * rv * nz; } } }
    if (left > 0) $('big').innerHTML = Math.ceil(left / 1000) <= 3 ? String(Math.ceil(left / 1000)) : `<small>${esc(race.track.name)} · get ready</small>`;
    else if (left > -900) $('big').textContent = 'GO!';
    else if (!race.finished) $('big').textContent = '';
    if (go && !race.finished) {
      const n = race.track.cps[nextIdx()];
      if (Math.hypot(n[0] - me.x, n[1] - me.z) < 13) {
        race.passed++;
        if (race.passed >= race.track.total) { race.finished = true; race.finishes[myId] = now - race.t0; gate.visible = false; send({ t: 'finish' }); const [p] = position(); $('big').innerHTML = `${ord(p)}<small>Finished · ${fmt(now - race.t0)}<br>Waiting for the others…</small>`; }
        else placeGate(gate, race.track, nextIdx());
      }
    }
    if (now - race.lastSend > 50) { race.lastSend = now; send({ t: 'state', s: [+me.x.toFixed(2), +me.z.toFixed(2), +me.h.toFixed(3), +me.vx.toFixed(2), +me.vz.toFixed(2), +me.steer.toFixed(2), +myProgress().toFixed(1)] }); }
    // remote cars: extrapolate from the last update, then ease toward it
    for (const r of remotes.values()) {
      const age = Math.min(.25, (now - r.at) / 1000), s = r.s, c = r.car, k = Math.min(1, dt * 12);
      const tx = s.x + s.vx * age, tz = s.z + s.vz * age;
      if (Math.hypot(tx - c.x, tz - c.z) > 25) { c.x = tx; c.z = tz; } else { c.x += (tx - c.x) * k; c.z += (tz - c.z) * k; }
      c.h += wrap(s.h - c.h) * k; c.steer = s.steer; c.vx = s.vx; c.vz = s.vz;
      c.vf = -Math.sin(c.h) * s.vx - Math.cos(c.h) * s.vz; c.vl = Math.cos(c.h) * s.vx - Math.sin(c.h) * s.vz;
      sync(c, dt); carSmoke(c, dt);
    }
    // HUD
    const [p, of] = position();
    $('pos').innerHTML = `${p}<small>/${of}</small>`;
    const t = race.track, lap = Math.min(t.laps, Math.floor(race.passed / t.cps.length) + 1);
    $('lap').textContent = t.loop ? `Lap ${lap}/${t.laps}` : `Checkpoint ${Math.min(race.passed + 1, t.total)}/${t.total}`;
    $('time').textContent = fmt(Math.max(0, race.finished ? race.finishes[myId] : now - race.t0));
    $('kmh').textContent = Math.round(Math.abs(me.vf) * 3.6);
    if (!race.finished) { const n = t.cps[nextIdx()], rel = wrap(Math.atan2(-(n[0] - me.x), -(n[1] - me.z)) - me.h); $('arrow').style.transform = `rotate(${-rel}rad)`; $('arrow').style.display = ''; $('cpd').textContent = Math.round(Math.hypot(n[0] - me.x, n[1] - me.z)) + ' m'; }
    else { $('arrow').style.display = 'none'; $('cpd').textContent = ''; }
    drawMap();
  }
  sync(me, dt);
  me.tail.emissiveIntensity = K.down && race.on ? 2.2 : .5;
  if (race.on) carSmoke(me, dt);
  updateParticles(dt);
  curtain.material.opacity = .14 + .08 * Math.sin(time * 5);
  // camera
  const hx = -Math.sin(me.h), hz = -Math.cos(me.h), sp = Math.abs(me.vf);
  if (!race.on) { const a = time * .15; camPos.set(me.x + Math.sin(a) * 11, 3.2, me.z + Math.cos(a) * 11); look.set(me.x, 1, me.z); }
  else { const back = 8.5 + sp * .03; camPos.lerp(new THREE.Vector3(me.x - hx * back, 3.1 + sp * .012, me.z - hz * back), 1 - Math.exp(-6 * dt)); look.set(me.x + hx * 5, 1.1, me.z + hz * 5); }
  cam.position.copy(camPos);
  if (shake > 0) { cam.position.x += (Math.random() - .5) * shake * .6; cam.position.y += (Math.random() - .5) * shake * .4; shake = Math.max(0, shake - dt * 2.5); }
  cam.lookAt(look);
  sunL.target.position.set(me.x, 0, me.z); sunL.position.set(me.x + SUN.x * 300, SUN.y * 300, me.z + SUN.z * 300);
  if (sky) sky.position.copy(cam.position);
  const fov = 62 + Math.min(18, sp * .28); if (Math.abs(cam.fov - fov) > .05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); }
  R.render(scene, cam);
}
placeOnGrid(me, TRACKS.circuit, 0); showLine(TRACKS.circuit); gate.visible = false;
requestAnimationFrame(frame);
$('create').disabled = false; $('create').textContent = 'Create a race'; $('join').disabled = false;
if (qcode) $('join').focus();
})();
