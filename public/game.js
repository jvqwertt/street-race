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
const flameM0 = new THREE.SpriteMaterial({ map: softT, color: 0x6fb8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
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
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: 0x5fe8ff, emissive: 0x13a3a8, emissiveIntensity: .5, transparent: true, opacity: .28, roughness: .1, depthWrite: false }));
  bubble.scale.set(1.6, 1.15, 3); bubble.position.y = .8; bubble.visible = false; g.add(bubble);
  const flames = [-.35, .35].map(x => { const f = new THREE.Sprite(flameM0); f.position.set(x, .38, 2.65); f.visible = false; body.add(f); return f; });
  const dglow = [-.9, .9].map(x => { const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: softT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); f.position.set(x, .25, 1.5); f.visible = false; g.add(f); return f; });
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.4), blobM); blob.rotation.x = -Math.PI / 2; blob.position.y = .03; g.add(blob);
  linearize(g); scene.add(g);
  const c = { g, body, wheels, tail, paint, bubble, flames, dglow, x: 0, z: 0, h: 0, vx: 0, vz: 0, steer: 0, vf: 0, vl: 0, smokeT: 0, boost: 0, spin: 0, shield: 0, cells: 0, dc: 0, item: null };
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
  if (c.spin > 0) inp = {};
  const top = MAX * (1 + c.cells * .015) * (c.boost > 0 ? 1.3 : 1);
  if (inp.up) vf += (vf < top ? (c.boost > 0 ? 36 : 21 + c.cells * .4) * (1 - Math.max(0, vf) / (top * 1.15)) : 0) * dt;
  if (c.boost > 0 && vf < top) vf += 14 * dt;
  if (vf > top) vf -= (vf - top) * 1.5 * dt;
  if (c.spin > 0) { vf *= Math.exp(-2 * dt); vl *= Math.exp(-2 * dt); }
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
    case 's': for (const [id, x, z, h, vx, vz, steer, prog, fl] of m.s) { if (id === myId) continue; const r = remotes.get(id); if (r) { r.s = { x, z, h, vx, vz, steer, prog, fl: fl | 0 }; r.at = performance.now(); } } break;
    case 'finish': race.finishes[m.id] = m.time; { const p = lobby && lobby.players.find(q => q.id === m.id); feed(`${p ? p.name : 'A driver'} finished · ${fmt(m.time)}`); } break;
    case 'left': { const r = remotes.get(m.id); if (r) { feed(`${r.name} left`); r.car.dispose(); remotes.delete(m.id); } } break;
    case 'results': showResults(m.list); break;
    case 'fx': if (race.on && m.fx && typeof m.fx === 'object') onFx(m.from, m.fx); break;
    case 'hit': if (race.on && !race.finished) getHit(m.kind, +m.x || 0, +m.z || 0); break;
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
  clearArcade(); buildPickups(track); Object.assign(me, { boost: 0, spin: 0, shield: 0, cells: 0, dc: 0 }); setItem(null); rolling = 0;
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
  race.on = false; gate.visible = false; clearArcade(); setItem(null); Object.assign(me, { boost: 0, spin: 0, shield: 0, dc: 0 }); carFx(me, {}); $('hud').hidden = true; $('pad').style.display = 'none'; $('big').innerHTML = '';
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

// ================= arcade layer: item boxes, energy cells, drift boost, weapons =================
const ITEMS = {
  nitro:  { name: 'Nitro', svg: '<path d="M22 6h12v6h-12zM18 12h20v34a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4z" fill="#1f6fd1"/><path d="M30 18l-8 14h6l-2 12 9-16h-6z" fill="#ffd23d"/>' },
  rocket: { name: 'Homing rocket', svg: '<path d="M28 4c8 6 10 16 9 30H19C18 20 20 10 28 4z" fill="#e8401c"/><circle cx="28" cy="20" r="4" fill="#fff"/><path d="M19 30l-7 12h8zM37 30l7 12h-8z" fill="#888"/><path d="M23 36h10l-5 14z" fill="#ffb040"/>' },
  oil:    { name: 'Oil slick', svg: '<path d="M28 8c8 12 14 20 14 28a14 14 0 0 1-28 0c0-8 6-16 14-28z" fill="#22252b"/><ellipse cx="22" cy="36" rx="3" ry="5" fill="#6a7cff" opacity=".7"/>' },
  spikes: { name: 'Spike strip', svg: '<rect x="4" y="34" width="48" height="8" rx="2" fill="#555"/><path d="M6 34l5-14 5 14zM16 34l5-14 5 14zM26 34l5-14 5 14zM36 34l5-14 5 14z" fill="#cfd3da"/>' },
  wave:   { name: 'Shockwave', svg: '<circle cx="28" cy="28" r="6" fill="#ffd23d"/><circle cx="28" cy="28" r="14" fill="none" stroke="#ff8a1f" stroke-width="4"/><circle cx="28" cy="28" r="22" fill="none" stroke="#e8401c" stroke-width="3" opacity=".7"/>' },
  shield: { name: 'Shield', svg: '<path d="M28 4l20 8v12c0 14-9 24-20 28C17 48 8 38 8 24V12z" fill="#13a3a8"/><path d="M28 12l12 5v8c0 9-5 15-12 18z" fill="#7fe6e8"/>' },
};
const ITEM_KEYS = Object.keys(ITEMS);
// leaders get defensive items, drivers at the back get the strong ones
const ODDS = { front: { oil: 3, spikes: 3, shield: 2, nitro: 1, wave: 1, rocket: 0 }, mid: { oil: 2, spikes: 2, shield: 2, nitro: 2, wave: 2, rocket: 2 }, back: { oil: 0, spikes: 1, shield: 1, nitro: 3, wave: 2, rocket: 4 } };
function rollItem() {
  const [p, n] = position(), f = n < 2 ? .5 : (p - 1) / (n - 1), t = ODDS[f < .34 ? 'front' : f > .66 ? 'back' : 'mid'];
  let sum = 0; for (const k in t) sum += t[k];
  let r = Math.random() * sum; for (const k in t) { r -= t[k]; if (r <= 0) return k; } return 'nitro';
}

const boxT = cv(128, 128, g => { const gr = g.createLinearGradient(0, 0, 128, 128); gr.addColorStop(0, '#ff3d7f'); gr.addColorStop(.5, '#ffb02e'); gr.addColorStop(1, '#2ec5ff'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 8; g.strokeRect(6, 6, 116, 116); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(72, 18); g.lineTo(38, 70); g.lineTo(60, 70); g.lineTo(52, 110); g.lineTo(90, 52); g.lineTo(67, 52); g.closePath(); g.fill(); });
const boxM = new THREE.MeshStandardMaterial({ map: boxT, emissive: 0xffffff, emissiveMap: boxT, emissiveIntensity: .45, roughness: .3, transparent: true, opacity: .92 });
const boxG = new THREE.BoxGeometry(1.7, 1.7, 1.7);
const cellM = new THREE.MeshStandardMaterial({ color: 0xff9a1f, emissive: 0xff7a00, emissiveIntensity: .9, roughness: .25, metalness: .3 });
const cellG = new THREE.OctahedronGeometry(.55, 0);
const pickGroup = new THREE.Group(); scene.add(pickGroup);
let pickups = [];
function buildPickups(track) {
  pickGroup.clear(); pickups = [];
  const n = track.cps.length, segs = track.loop ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = track.cps[i], b = track.cps[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, px = -dz, pz = dx;
    const rows = [28]; if (len >= 3 * P) rows.push(len - 28);
    for (const d of rows) for (const o of [-5, 0, 5]) { const m = new THREE.Mesh(boxG, boxM); m.castShadow = true; m.position.set(a[0] + dx * d + px * o, 1.4, a[1] + dz * d + pz * o); pickGroup.add(m); pickups.push({ m, box: true, off: 0, ph: Math.random() * 6 }); }
    for (let d = 40; d < len - 12; d += 11) {
      if (rows.some(r => Math.abs(r - d) < 9)) continue;
      const o = 4 * Math.sin(d / 18 + i), m = new THREE.Mesh(cellG, cellM); m.position.set(a[0] + dx * d + px * o, 1.1, a[1] + dz * d + pz * o); pickGroup.add(m); pickups.push({ m, box: false, off: 0, ph: Math.random() * 6 });
    }
  }
}

// hazards (oil, spikes) and rockets, shared through the server
const oilT = cv(128, 128, g => { const r = g.createRadialGradient(64, 64, 10, 64, 64, 62); r.addColorStop(0, 'rgba(10,10,14,.95)'); r.addColorStop(.7, 'rgba(20,20,30,.9)'); r.addColorStop(1, 'rgba(20,20,30,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(120,140,255,.35)'; g.lineWidth = 3; g.beginPath(); g.arc(50, 52, 18, 0, 3); g.stroke(); });
const oilM = new THREE.MeshStandardMaterial({ map: oilT, transparent: true, roughness: .05, metalness: .6, depthWrite: false });
const spikeM = new THREE.MeshStandardMaterial({ color: 0xc9ccd4, roughness: .3, metalness: .9 });
const hazards = new Map(), rockets = new Map();
let fxN = 0;
const newId = () => myId + '-' + (++fxN);
function addHazard(id, kind, x, z, h) {
  if (hazards.has(id)) return;
  let m;
  if (kind === 'oil') { m = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 5.5), oilM); m.rotation.x = -Math.PI / 2; m.position.set(x, .04, z); m.renderOrder = 1; }
  else { m = new THREE.Group(); const base = new THREE.Mesh(new THREE.BoxGeometry(5, .08, .6), trim); m.add(base); for (let i = -2; i <= 2; i += .5) { const s = new THREE.Mesh(new THREE.ConeGeometry(.12, .35, 5), spikeM); s.position.set(i, .2, 0); s.castShadow = true; m.add(s); } m.position.set(x, .05, z); m.rotation.y = h; }
  scene.add(m); hazards.set(id, { kind, x, z, m, t: 25 });
}
function removeHazard(id) { const h = hazards.get(id); if (h) { scene.remove(h.m); hazards.delete(id); } }
const rocketG = new THREE.Group();
{ const b = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, 1.2, 10), new THREE.MeshStandardMaterial({ color: 0xe8401c, roughness: .3 })); b.rotation.x = Math.PI / 2; rocketG.add(b); const n = new THREE.Mesh(new THREE.ConeGeometry(.18, .4, 10), new THREE.MeshStandardMaterial({ color: 0xf1f1f4 })); n.rotation.x = -Math.PI / 2; n.position.z = -.8; rocketG.add(n); }
const flameM = new THREE.SpriteMaterial({ map: softT, color: 0xffa030, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
function addRocket(id, owner, target, x, z, h) {
  if (rockets.has(id)) return;
  const m = rocketG.clone(); const f = new THREE.Sprite(flameM); f.scale.setScalar(1.4); f.position.z = .9; m.add(f);
  m.position.set(x, 1, z); scene.add(m); rockets.set(id, { owner, target, x, z, h, life: 6, m });
}
function removeRocket(id, boom) { const r = rockets.get(id); if (!r) return; if (boom) explode(r.x, r.z); scene.remove(r.m); rockets.delete(id); }
const ringM = new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: .6, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
const rings = [];
function ring(x, z, max) { const m = new THREE.Mesh(new THREE.RingGeometry(.8, 1.4, 40), ringM.clone()); m.rotation.x = -Math.PI / 2; m.position.set(x, .3, z); scene.add(m); rings.push({ m, t: 0, max }); }
function explode(x, z) { sparkBurst(x, z); sparkBurst(x, z); ring(x, z, 6); for (let i = 0; i < 6; i++) smoke(x + (Math.random() - .5) * 2, z + (Math.random() - .5) * 2, 0, 0); }
function clearArcade() { for (const id of [...hazards.keys()]) removeHazard(id); for (const id of [...rockets.keys()]) removeRocket(id); for (const r of rings) scene.remove(r.m); rings.length = 0; pickGroup.clear(); pickups = []; }
function carPos(id) { if (id === myId) return me; const r = remotes.get(id); return r ? r.car : null; }

// item slot
let rolling = 0;
function setItem(k) { me.item = k; $('itemic').innerHTML = k ? `<svg viewBox="0 0 56 56">${ITEMS[k].svg}</svg>` : ''; $('itemnm').textContent = k ? ITEMS[k].name : 'No item'; $('item').classList.toggle('has', !!k); }
function useItem() {
  if (!race.on || !me.item || rolling > 0 || me.spin > 0 || race.t0 > performance.now()) return;
  const k = me.item; setItem(null);
  const fx = -Math.sin(me.h), fz = -Math.cos(me.h);
  if (k === 'nitro') me.boost = Math.max(me.boost, 2.2);
  else if (k === 'shield') me.shield = 10;
  else if (k === 'oil' || k === 'spikes') { const id = newId(), x = me.x - fx * 4.5, z = me.z - fz * 4.5; addHazard(id, k, x, z, me.h); send({ t: 'fx', fx: { k: 'haz', id, kind: k, x, z, h: me.h } }); }
  else if (k === 'rocket') {
    // aim at the driver just ahead in the race, else the nearest car in front
    const mine = myProgress(); let best = null, bv = Infinity;
    for (const [id, r] of remotes) { if (race.finishes[id] != null) continue; const d = r.s.prog - mine; if (d > 0 && d < bv) { bv = d; best = id; } }
    if (best == null) for (const [id, r] of remotes) { const dx = r.car.x - me.x, dz = r.car.z - me.z, d = Math.hypot(dx, dz); if ((dx * fx + dz * fz) / d > .5 && d < bv) { bv = d; best = id; } }
    const id = newId(), x = me.x + fx * 3, z = me.z + fz * 3;
    addRocket(id, myId, best, x, z, me.h); send({ t: 'fx', fx: { k: 'rocket', id, target: best, x, z, h: me.h } });
  } else if (k === 'wave') {
    ring(me.x, me.z, 16); send({ t: 'fx', fx: { k: 'wave', x: me.x, z: me.z } });
    for (const [id, r] of remotes) if (Math.hypot(r.car.x - me.x, r.car.z - me.z) < 16) send({ t: 'hit', to: id, kind: 'wave', x: me.x, z: me.z });
  }
}
function getHit(kind, x, z) {
  if (me.shield > 0) { me.shield = 0; sparkBurst(me.x, me.z); feed('Shield blocked a hit'); return; }
  if (kind === 'spikes') { me.vx *= .35; me.vz *= .35; me.spin = .6; }
  else { me.spin = 1.3; me.vx *= .5; me.vz *= .5; }
  if (kind === 'wave') { const dx = me.x - x, dz = me.z - z, d = Math.hypot(dx, dz) || 1; me.vx += dx / d * 16; me.vz += dz / d * 16; }
  if (kind === 'rocket') explode(me.x, me.z);
  me.cells = Math.max(0, me.cells - 3); shake = 1; me.boost = 0; me.dc = 0;
}
function onFx(from, f) {
  const num = v => typeof v === 'number' && Number.isFinite(v);
  const sid = v => typeof v === 'string' && v.length < 24;
  if (f.k === 'haz' && sid(f.id) && (f.kind === 'oil' || f.kind === 'spikes') && num(f.x) && num(f.z) && num(f.h)) addHazard(f.id, f.kind, f.x, f.z, f.h);
  else if (f.k === 'rm' && sid(f.id)) removeHazard(f.id);
  else if (f.k === 'rocket' && sid(f.id) && num(f.x) && num(f.z) && num(f.h)) addRocket(f.id, from, num(f.target) ? f.target : null, f.x, f.z, f.h);
  else if (f.k === 'boom' && sid(f.id)) removeRocket(f.id, true);
  else if (f.k === 'wave' && num(f.x) && num(f.z)) ring(f.x, f.z, 16);
}
function arcadeStep(dt, now) {
  const go = race.on && race.t0 <= now;
  // pickups
  for (const p of pickups) {
    if (p.off > 0) { p.off -= dt; p.m.visible = p.off <= 0; continue; }
    p.m.rotation.y += dt * (p.box ? 1.2 : 3); p.m.position.y = (p.box ? 1.4 : 1.1) + Math.sin(time * 3 + p.ph) * .15;
    if (!go || me.spin > 0) continue;
    if (Math.hypot(p.m.position.x - me.x, p.m.position.z - me.z) < (p.box ? 2.3 : 2)) {
      p.off = p.box ? 4 : 8; p.m.visible = false;
      if (p.box) { sparkBurst(p.m.position.x, p.m.position.z); if (!me.item && rolling <= 0) rolling = .8; }
      else if (me.cells < 10) me.cells++;
    }
  }
  if (rolling > 0) { rolling -= dt; setItem(ITEM_KEYS[(time * 14 | 0) % ITEM_KEYS.length]); if (rolling <= 0) setItem(rollItem()); }
  // hazards I drive into
  for (const [id, h] of hazards) {
    h.t -= dt; if (h.t <= 0) { removeHazard(id); continue; }
    if (go && me.spin <= 0 && Math.hypot(h.x - me.x, h.z - me.z) < (h.kind === 'oil' ? 2.6 : 2.4)) { getHit(h.kind, h.x, h.z); removeHazard(id); send({ t: 'fx', fx: { k: 'rm', id } }); }
  }
  // rockets home in; only the owner decides a hit
  for (const [id, r] of rockets) {
    r.life -= dt;
    const t = r.target != null ? carPos(r.target) : null;
    if (t) { const want = Math.atan2(-(t.x - r.x), -(t.z - r.z)); r.h += THREE.MathUtils.clamp(wrap(want - r.h), -3.2 * dt, 3.2 * dt); }
    r.x += -Math.sin(r.h) * 75 * dt; r.z += -Math.cos(r.h) * 75 * dt;
    r.m.position.set(r.x, 1, r.z); r.m.rotation.y = r.h;
    if (Math.random() < .5) smoke(r.x, r.z, 0, 0);
    const probe = { x: r.x, z: r.z, vx: 0, vz: 0 };
    const wall = collide(probe) > 0 || probe.x !== r.x || probe.z !== r.z;
    if (r.owner === myId) {
      const hitCar = t && Math.hypot(t.x - r.x, t.z - r.z) < 2.6;
      if (hitCar || wall || r.life <= 0) { if (hitCar) send({ t: 'hit', to: r.target, kind: 'rocket', x: r.x, z: r.z }); send({ t: 'fx', fx: { k: 'boom', id } }); removeRocket(id, true); }
    } else if (r.life <= -1) removeRocket(id, false);
  }
  for (let i = rings.length - 1; i >= 0; i--) { const g = rings[i]; g.t += dt; const k = g.t / .6; g.m.scale.setScalar(1 + k * g.max); g.m.material.opacity = .6 * (1 - k); if (k >= 1) { scene.remove(g.m); rings.splice(i, 1); } }
  // my timers, drift charge
  me.boost = Math.max(0, me.boost - dt); me.spin = Math.max(0, me.spin - dt); me.shield = Math.max(0, me.shield - dt);
  if (go && me.spin <= 0 && K.drift && Math.abs(me.vl) > 2.5 && Math.abs(me.vf) > 12) me.dc += dt;
  else if (!K.drift && me.dc > 0) { const lvl = me.dc > 2.2 ? 3 : me.dc > 1.4 ? 2 : me.dc > .7 ? 1 : 0; if (lvl) me.boost = Math.max(me.boost, [0, .7, 1.1, 1.6][lvl]); me.dc = 0; }
  const lvl = me.dc > 2.2 ? 3 : me.dc > 1.4 ? 2 : me.dc > .7 ? 1 : 0;
  $('dbar').firstChild.style.width = Math.min(100, me.dc / 2.2 * 100) + '%';
  $('dbar').firstChild.style.background = ['#888', '#3fa9ff', '#ff8a1f', '#c04bff'][lvl];
  $('celln').textContent = me.cells;
  carFx(me, { shield: me.shield > 0, boost: me.boost > 0, spin: me.spin, dl: lvl });
}
const DRIFT_COL = [0, 0x3fa9ff, 0xff8a1f, 0xc04bff];
function carFx(c, f) {
  c.bubble.visible = !!f.shield;
  for (const s of c.flames) { s.visible = !!f.boost; s.scale.setScalar(.9 + Math.random() * .6); }
  for (const s of c.dglow) { s.visible = f.dl > 0; if (f.dl) s.material.color.setHex(DRIFT_COL[f.dl]); s.scale.setScalar(.8 + Math.random() * .5); }
  c.body.rotation.y = f.spin > 0 ? f.spin * Math.PI * 3 : 0;
}
const flags = () => (me.shield > 0 ? 1 : 0) | (me.boost > 0 ? 2 : 0) | (me.spin > 0 ? 4 : 0);
addEventListener('keydown', e => { if ((e.code === 'KeyE' || e.code === 'Enter' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); useItem(); } });
$('useitem').addEventListener('pointerdown', e => { e.preventDefault(); useItem(); });
$('item').addEventListener('click', useItem);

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
    if (now - race.lastSend > 50) { race.lastSend = now; send({ t: 'state', s: [+me.x.toFixed(2), +me.z.toFixed(2), +me.h.toFixed(3), +me.vx.toFixed(2), +me.vz.toFixed(2), +me.steer.toFixed(2), +myProgress().toFixed(1), flags()] }); }
    // remote cars: extrapolate from the last update, then ease toward it
    for (const r of remotes.values()) {
      const age = Math.min(.25, (now - r.at) / 1000), s = r.s, c = r.car, k = Math.min(1, dt * 12);
      const tx = s.x + s.vx * age, tz = s.z + s.vz * age;
      if (Math.hypot(tx - c.x, tz - c.z) > 25) { c.x = tx; c.z = tz; } else { c.x += (tx - c.x) * k; c.z += (tz - c.z) * k; }
      c.h += wrap(s.h - c.h) * k; c.steer = s.steer; c.vx = s.vx; c.vz = s.vz;
      c.vf = -Math.sin(c.h) * s.vx - Math.cos(c.h) * s.vz; c.vl = Math.cos(c.h) * s.vx - Math.sin(c.h) * s.vz;
      sync(c, dt); carSmoke(c, dt); carFx(c, { shield: s.fl & 1, boost: s.fl & 2, spin: s.fl & 4 ? (time * 1.6) % 1.3 + .01 : 0 });
    }
    arcadeStep(dt, now);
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
