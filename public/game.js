// Street Race client: 3D city, car physics, online races.
(() => {
const $ = id => document.getElementById(id);
const touch = matchMedia('(pointer:coarse)').matches;
if (touch) document.body.classList.add('touch');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const PAINTS = ['#ff2e88', '#22d8ff', '#ffc72e', '#eeeef4', '#7dff5a', '#a46bff', '#ff6a2e', '#3a6bff'];
const fmt = ms => { if (ms == null) return 'DNF'; const m = Math.floor(ms / 60000), s = (ms % 60000) / 1000; return m + ':' + s.toFixed(3).padStart(6, '0'); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

let myColor = PAINTS.includes(store.get('sr-color')) ? store.get('sr-color') : PAINTS[0];
$('name').value = store.get('sr-name') || '';
$('paint').innerHTML = PAINTS.map(c => `<button style="background:${c}" aria-label="Paint ${c}" aria-pressed="${c === myColor}" data-c="${c}"></button>`).join('');
const qcode = new URLSearchParams(location.search).get('room');
if (qcode) $('code').value = qcode.toUpperCase().slice(0, 4);

if (!window.THREE) { $('create').textContent = 'Could not load the 3D engine'; return; }

// ================= renderer =================
const canvas = $('c');
const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const DPR = Math.min(devicePixelRatio, touch ? 1.5 : 2);
R.setPixelRatio(DPR); R.setSize(innerWidth, innerHeight);
const scene = new THREE.Scene();
const FOG = 0x150f28;
scene.background = new THREE.Color(FOG);
scene.fog = new THREE.FogExp2(FOG, .0085);
const cam = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .1, 700);

const pm = new THREE.PMREMGenerator(R);
const es = new THREE.Scene();
es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 8), new THREE.MeshBasicMaterial({ color: 0x0b0918, side: THREE.BackSide })));
[[0xff2e88, -22, 10, -12], [0x22e0ff, 22, 12, 6], [0xffb050, 0, 24, 22], [0x7a5cff, -12, 8, 26], [0xffffff, 0, 40, 0]].forEach(([c, x, y, z]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(16, 5, 1), new THREE.MeshBasicMaterial({ color: c })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); });
scene.environment = pm.fromScene(es, .03).texture;
scene.add(new THREE.HemisphereLight(0x6a58b0, 0x0a0a14, .55));
const moon = new THREE.DirectionalLight(0x8da0ff, .3); moon.position.set(-50, 100, 30); scene.add(moon);

// same seed for every player, so everyone races in the same city
let seed = 20261213;
const rng = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rnd = (a, b) => a + rng() * (b - a);

function cv(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return new THREE.CanvasTexture(c); }
const glowT = cv(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
function winT(pal, p) { const t = cv(128, 128, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { if (rng() < p) { const c = pal[rng() * pal.length | 0], k = .45 + rng() * .55; g.fillStyle = `rgb(${c[0] * k | 0},${c[1] * k | 0},${c[2] * k | 0})`; } else g.fillStyle = '#050608'; g.fillRect(i * 32 + 5, j * 32 + 7, 22, 17); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
const pals = [[[255, 214, 150]], [[200, 225, 255]], [[255, 214, 150], [180, 230, 255]], [[120, 255, 230], [255, 214, 150]], [[255, 190, 120]], [[230, 230, 255], [255, 120, 200]]];
const bMats = pals.map((p, i) => new THREE.MeshStandardMaterial({ color: 0x1a1c27, roughness: .5, metalness: .45, envMapIntensity: .45, emissive: 0xffffff, emissiveIntensity: .75, emissiveMap: winT(p, .2 + i * .05) }));

function merge(gs) { let n = 0, ni = 0; gs.forEach(g => { n += g.attributes.position.count; ni += g.index.count; }); const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Uint32Array(ni); let o = 0, oi = 0; gs.forEach(g => { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uv.set(g.attributes.uv.array, o * 2); const ia = g.index.array; for (let i = 0; i < ia.length; i++) idx[oi + i] = ia[i] + o; o += g.attributes.position.count; oi += ia.length; }); const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); m.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); m.setIndex(new THREE.BufferAttribute(idx, 1)); return m; }
function bGeo(w, h, d) { const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv; for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; if (f == 2 || f == 3) uv.setXY(i, .01, .01); else { const s = f < 2 ? d : w; uv.setXY(i, uv.getX(i) * s / 8, uv.getY(i) * h / 8); } } return g; }
function plane(w, h, x, y, z, rx, ry) { const g = new THREE.PlaneGeometry(w, h); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; }

// ================= city =================
const N = 8, P = 56, B = 40, H = N * P / 2, LIM = (N / 2 + .5) * P;
const city = new THREE.Group(); scene.add(city);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ color: 0x0b0c12, roughness: .16, metalness: .55, transparent: true, opacity: .8, envMapIntensity: 1 }));
ground.rotation.x = -Math.PI / 2; ground.renderOrder = 1; scene.add(ground);

const SIGNS = [['HOTEL', '#ff2e88'], ['NOODLE', '#2ef2ff'], ['24H', '#ffd23d'], ['ARCADE', '#a46bff'], ['BAR', '#ff6a3d'], ['GARAGE', '#3dffa2'], ['CLUB', '#ff2e88'], ['TAXI', '#ffd23d']];
const signMats = SIGNS.map(([w, c]) => { const t = cv(64, 256, g => { g.fillStyle = '#120818'; g.fillRect(0, 0, 64, 256); g.strokeStyle = c; g.lineWidth = 5; g.shadowColor = c; g.shadowBlur = 14; g.strokeRect(7, 7, 50, 242); g.fillStyle = '#fff'; g.font = 'bold 36px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const st = 236 / w.length; for (let i = 0; i < w.length; i++) g.fillText(w[i], 32, 10 + st * (i + .5)); }); const m = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }); m.color.setScalar(1.5); return m; });
const pool = c => new THREE.MeshBasicMaterial({ map: glowT, color: c, transparent: true, opacity: .32, blending: THREE.AdditiveBlending, depthWrite: false });
const bG = bMats.map(() => []), walk = [], poles = [], heads = [], signG = SIGNS.map(() => []), signPool = SIGNS.map(() => []), lampPool = [], marks = [];
const beaconMat = new THREE.SpriteMaterial({ map: glowT, color: 0xff2030, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
function building(x, z, w, h, d) { const g = bGeo(w, h, d); g.translate(x, .25 + h / 2, z); bG[rng() * bMats.length | 0].push(g); if (h > 58) { const s = new THREE.Sprite(beaconMat); s.position.set(x, h + 1.2, z); s.scale.setScalar(3); s.renderOrder = 2; city.add(s); } }
for (let i = -1; i <= N; i++) for (let j = -1; j <= N; j++) {
  const cx = (i - (N - 1) / 2) * P, cz = (j - (N - 1) / 2) * P;
  const s = new THREE.BoxGeometry(B, .25, B); s.translate(cx, .125, cz); walk.push(s);
  const outer = i < 0 || j < 0 || i >= N || j >= N, dc = Math.hypot(cx, cz) / H;
  if (outer) { building(cx, cz, rnd(32, 38), rnd(30, 100), rnd(32, 38)); continue; }
  if (rng() < .18) { building(cx, cz, rnd(28, 34), rnd(60, 120) * (1.3 - dc * .6), rnd(28, 34)); continue; }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = rnd(12, 18.5), d = rnd(12, 18.5), h = Math.max(10, rnd(10, 80) * (1.25 - dc * .7)), bx = cx + sx * 10, bz = cz + sz * 10;
    building(bx, bz, w, h, d);
    if (rng() < .45) {
      const k = rng() * SIGNS.length | 0, y = rnd(5, 11);
      if (rng() < .5) { const x = bx + sx * (w / 2 + .85), z = bz + rnd(-3, 3); signG[k].push(plane(1.6, 6.4, x, y, z)); signPool[k].push(plane(16, 16, cx + sx * 24, .04, z, -Math.PI / 2)); }
      else { const z = bz + sz * (d / 2 + .85), x = bx + rnd(-3, 3); signG[k].push(plane(1.6, 6.4, x, y, z, 0, Math.PI / 2)); signPool[k].push(plane(16, 16, x, .04, cz + sz * 24, -Math.PI / 2)); }
    }
  }
}
const lampSpr = new THREE.SpriteMaterial({ map: glowT, color: 0xffc890, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
const lampSprR = new THREE.SpriteMaterial({ map: glowT, color: 0x7a5a40, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
for (let k = -N / 2; k <= N / 2; k++) for (let m = -N / 2; m <= N / 2; m++) {
  const x = k * P, z = m * P;
  const p = new THREE.CylinderGeometry(.12, .16, 7, 6); p.translate(x + 9, 3.5, z + 9); poles.push(p);
  const a = new THREE.BoxGeometry(2.2, .12, .12); a.rotateY(-Math.PI / 4); a.translate(x + 8.3, 6.95, z + 8.3); poles.push(a);
  const h = new THREE.BoxGeometry(.7, .18, .7); h.translate(x + 7.7, 6.85, z + 7.7); heads.push(h);
  const s = new THREE.Sprite(lampSpr); s.position.set(x + 7.7, 6.7, z + 7.7); s.scale.setScalar(4.5); s.renderOrder = 2; scene.add(s);
  const s2 = new THREE.Sprite(lampSprR); s2.position.set(x + 7.7, -6.7, z + 7.7); s2.scale.setScalar(4.5); scene.add(s2);
  lampPool.push(plane(17, 17, x + 5, .03, z + 5, -Math.PI / 2));
  for (const [ox, oz, rot] of [[0, -10.5, 0], [0, 10.5, 0], [-10.5, 0, 1], [10.5, 0, 1]]) for (let t = -3; t <= 3; t++) {
    if (Math.abs(x) > H - 1 && ox * Math.sign(x) > 0 || Math.abs(z) > H - 1 && oz * Math.sign(z) > 0) continue;
    marks.push(rot ? plane(4, .7, x + ox, .02, z + oz + t * 1.9, -Math.PI / 2) : plane(.7, 4, x + ox + t * 1.9, .02, z + oz, -Math.PI / 2));
  }
  for (let t = 0; t < 7; t++) { const o = 11 + t * 6.1; if (m < N / 2) marks.push(plane(.22, 3, x, .02, z + o, -Math.PI / 2)); if (k < N / 2) marks.push(plane(3, .22, x + o, .02, z, -Math.PI / 2)); }
}
const mm = (gs, mat, par) => { if (!gs.length) return null; const m = new THREE.Mesh(merge(gs), mat); (par || city).add(m); return m; };
bG.forEach((g, i) => mm(g, bMats[i]));
mm(walk, new THREE.MeshStandardMaterial({ color: 0x1c1e28, roughness: .8, metalness: .1, envMapIntensity: .25 }));
mm(poles, new THREE.MeshStandardMaterial({ color: 0x2a2c36, roughness: .4, metalness: .8 }));
mm(heads, new THREE.MeshBasicMaterial({ color: 0xffe2b8 }));
signG.forEach((g, i) => mm(g, signMats[i]));
const refl = city.clone(); refl.scale.y = -1; scene.add(refl);
refl.traverse(o => { if (o.isSprite) o.visible = false; });
mm(lampPool, pool(0xffb46b), scene).renderOrder = 2;
signPool.forEach((g, i) => { const m = mm(g, pool(SIGNS[i][1]), scene); if (m) { m.renderOrder = 2; m.material.opacity = .4; } });
mm(marks, new THREE.MeshBasicMaterial({ color: 0x8d8878 }), scene);

// ================= tracks =================
const TRACKS = {
  circuit: { name: 'Circuit', loop: true, laps: 3, pts: [[0, 3], [0, -2], [3, -2], [3, 1], [1, 1], [1, 3]] },
  sprint: { name: 'City sprint', loop: false, laps: 1, pts: [[-4, 3], [-4, 0], [-1, 0], [-1, -3], [2, -3], [2, -1], [4, -1], [4, -4]] },
};
for (const t of Object.values(TRACKS)) {
  t.cps = t.pts.map(([k, m]) => [k * P, m * P]);
  t.total = t.loop ? t.laps * t.cps.length : t.cps.length - 1;
}
// checkpoint gate
const gate = new THREE.Group(); scene.add(gate);
const gateMat = new THREE.MeshBasicMaterial({ color: 0x2ef2ff }); gateMat.color.multiplyScalar(1.6);
const gatePost = new THREE.BoxGeometry(.5, 8, .5);
[-8.6, 8.6].forEach(x => { const p = new THREE.Mesh(gatePost, gateMat); p.position.set(x, 4, 0); gate.add(p); });
const gateBar = new THREE.Mesh(new THREE.BoxGeometry(17.7, .7, .5), gateMat); gateBar.position.y = 8; gate.add(gateBar);
const gateGlow = new THREE.Mesh(new THREE.PlaneGeometry(17, 10), new THREE.MeshBasicMaterial({ map: glowT, color: 0x2ef2ff, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false }));
gateGlow.rotation.x = -Math.PI / 2; gateGlow.position.y = .05; gateGlow.renderOrder = 2; gate.add(gateGlow);
const checkerT = cv(128, 32, g => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#eee'; g.fillRect(i * 8, j * 8, 8, 8); } });
const lineMesh = new THREE.Mesh(new THREE.PlaneGeometry(16, 3), new THREE.MeshBasicMaterial({ map: checkerT, color: 0x999999 }));
lineMesh.rotation.x = -Math.PI / 2; lineMesh.position.y = .025;
const lineGroup = new THREE.Group(); lineGroup.add(lineMesh); scene.add(lineGroup);
lineGroup.add(lineMesh); lineMesh.position.set(0, .025, 0);
function placeGate(obj, track, i) {
  const c = track.cps[i], prev = track.cps[(i - 1 + track.cps.length) % track.cps.length];
  const nx = track.loop || i > 0 ? c[0] - prev[0] : track.cps[1][0] - c[0], nz = track.loop || i > 0 ? c[1] - prev[1] : track.cps[1][1] - c[1];
  obj.position.set(c[0], 0, c[1]); obj.rotation.y = Math.atan2(nx, nz);
}
function showLine(track) {
  const i = track.loop ? 0 : track.cps.length - 1, c = track.cps[i], o = track.loop ? track.cps[1] : track.cps[i - 1];
  lineGroup.position.set(c[0], 0, c[1]); lineGroup.rotation.y = Math.atan2(o[0] - c[0], o[1] - c[1]);
}

// ================= cars =================
function shape(pts) { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) s.lineTo(p[0], p[1]); return s; }
function ext(pts, w, b) { const g = new THREE.ExtrudeGeometry(shape(pts), { depth: w, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, steps: 1 }); g.rotateY(-Math.PI / 2); g.translate(w / 2, 0, 0); return g; }
const BODY = ext([[-2.25, .28], [-2.32, .55], [-2.15, .74], [-1, .92], [1.75, .98], [2.25, .98], [2.32, .6], [2.25, .28]], 1.78, .06);
const CABIN = ext([[-.95, .9], [-.15, 1.3], [.85, 1.3], [1.8, .97]], 1.56, .05);
const glass = new THREE.MeshStandardMaterial({ color: 0x05060a, roughness: .05, metalness: .9, envMapIntensity: 1.4 });
const tyre = new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: .8 });
const rim = new THREE.MeshStandardMaterial({ color: 0xb8bcc8, roughness: .25, metalness: 1 });
const dark = new THREE.MeshStandardMaterial({ color: 0x0d0e12, roughness: .5, metalness: .5 });
const TY = new THREE.CylinderGeometry(.37, .37, .28, 20); TY.rotateZ(Math.PI / 2);
const RI = new THREE.CylinderGeometry(.24, .24, .3, 12); RI.rotateZ(Math.PI / 2);
const box = (w, h, d, mat, x, y, z, par) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); par.add(m); return m; };
const spr = (mat, x, y, z, s, par) => { const o = new THREE.Sprite(mat); o.position.set(x, y, z); o.scale.setScalar(s); o.renderOrder = 2; par.add(o); return o; };
const headM = new THREE.MeshBasicMaterial({ color: 0xffffff }); headM.color.setScalar(2);
const headS = new THREE.SpriteMaterial({ map: glowT, color: 0xeaf4ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .8 });
const tailS = new THREE.SpriteMaterial({ map: glowT, color: 0xff2030, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .7 });
function nameTag(text, color) {
  const t = cv(256, 64, g => { g.fillStyle = 'rgba(14,11,30,.75)'; g.beginPath(); g.roundRect ? g.roundRect(4, 8, 248, 48, 12) : g.rect(4, 8, 248, 48); g.fill(); g.fillStyle = color; g.fillRect(16, 24, 16, 16); g.fillStyle = '#fff'; g.font = 'bold 28px sans-serif'; g.textBaseline = 'middle'; g.fillText(text, 42, 33, 200); });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set(4, 1, 1); s.position.y = 2.7; s.renderOrder = 3; return s;
}
function makeCar(color, opts = {}) {
  const paint = new THREE.MeshStandardMaterial({ color, roughness: .28, metalness: .55, envMapIntensity: 1.3 });
  const build = () => {
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
    body.add(new THREE.Mesh(BODY, paint)); body.add(new THREE.Mesh(CABIN, glass));
    box(1.7, .06, .34, dark, 0, 1.14, 2.05, body); box(.07, .16, .12, dark, -.6, 1.04, 2.05, body); box(.07, .16, .12, dark, .6, 1.04, 2.05, body);
    box(.42, .09, .06, headM, -.62, .66, -2.3, body); box(.42, .09, .06, headM, .62, .66, -2.3, body);
    const tail = new THREE.MeshBasicMaterial({ color: 0xb01020 }); box(1.5, .07, .06, tail, 0, .84, 2.33, body);
    const wheels = [];
    for (const [x, z] of [[-.9, -1.4], [.9, -1.4], [-.9, 1.42], [.9, 1.42]]) { const piv = new THREE.Group(), spin = new THREE.Group(); piv.position.set(x, .37, z); piv.add(spin); spin.add(new THREE.Mesh(TY, tyre)); spin.add(new THREE.Mesh(RI, rim)); g.add(piv); wheels.push({ piv, spin, front: z < 0 }); }
    scene.add(g);
    return { g, body, wheels, tail };
  };
  const c = Object.assign(build(), { paint, x: 0, z: 0, h: 0, vx: 0, vz: 0, steer: 0, vf: 0, vl: 0 });
  spr(headS, -.62, .66, -2.4, 1.6, c.body); spr(headS, .62, .66, -2.4, 1.6, c.body); spr(tailS, -.6, .84, 2.42, 1.1, c.body); spr(tailS, .6, .84, 2.42, 1.1, c.body);
  if (opts.local) {
    const sp = new THREE.SpotLight(0xf2f6ff, 3.2, 70, .5, .55, 1.2); sp.position.set(0, .8, -2); sp.target.position.set(0, 0, -20); c.g.add(sp, sp.target);
    const ug = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 6), new THREE.MeshBasicMaterial({ map: glowT, color: 0x22d8ff, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false }));
    ug.rotation.x = -Math.PI / 2; ug.position.y = .05; ug.renderOrder = 2; c.g.add(ug); c.ug = ug;
  }
  if (opts.name) c.g.add(c.tag = nameTag(opts.name, color));
  c.ref = build(); c.ref.g.scale.y = -1;
  c.dispose = () => { scene.remove(c.g); scene.remove(c.ref.g); };
  return c;
}
const me = makeCar(myColor, { local: true });

// ================= rain =================
const RN = touch ? 1200 : 2600, rp = new Float32Array(RN * 6);
const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xa8baff, transparent: true, opacity: .3, depthWrite: false }));
rain.frustumCulled = false; rain.renderOrder = 3; scene.add(rain);
for (let i = 0; i < RN; i++) rp[i * 6 + 1] = -1;

// ================= effects =================
let comp = null;
if (THREE.EffectComposer && THREE.UnrealBloomPass) { comp = new THREE.EffectComposer(R); comp.setPixelRatio(DPR); comp.addPass(new THREE.RenderPass(scene, cam)); comp.addPass(new THREE.UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .85, .45, .55)); }
addEventListener('resize', () => { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); R.setSize(innerWidth, innerHeight); if (comp) comp.setSize(innerWidth, innerHeight); });

// ================= input =================
const K = { up: 0, down: 0, left: 0, right: 0, drift: 0 };
const KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'drift' };
addEventListener('keydown', e => { if (KEYMAP[e.code] && document.activeElement.tagName !== 'INPUT') { K[KEYMAP[e.code]] = 1; e.preventDefault(); } });
addEventListener('keyup', e => { if (KEYMAP[e.code]) K[KEYMAP[e.code]] = 0; });
addEventListener('blur', () => { for (const k in K) K[k] = 0; });
document.querySelectorAll('#pad button').forEach(b => { const k = b.dataset.k, on = v => e => { e.preventDefault(); K[k] = v; b.classList.toggle('on', !!v); }; b.addEventListener('pointerdown', on(1)); ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, on(0))); });

// ================= physics =================
function collide(c) {
  const r = 1.4;
  const bx = (Math.round(c.x / P - .5) + .5) * P, bz = (Math.round(c.z / P - .5) + .5) * P;
  if (Math.abs(bx) <= LIM + 1 && Math.abs(bz) <= LIM + 1) {
    const dx = c.x - bx, dz = c.z - bz, e = B / 2 + r;
    if (Math.abs(dx) < e && Math.abs(dz) < e) {
      if (e - Math.abs(dx) < e - Math.abs(dz)) { c.x = bx + Math.sign(dx) * e; c.vx *= -.3; c.vz *= .85; }
      else { c.z = bz + Math.sign(dz) * e; c.vz *= -.3; c.vx *= .85; }
    }
  }
  const L = H + 6.5;
  if (Math.abs(c.x) > L) { c.x = Math.sign(c.x) * L; c.vx *= -.3; }
  if (Math.abs(c.z) > L) { c.z = Math.sign(c.z) * L; c.vz *= -.3; }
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
  collide(c);
}
function sync(c, dt) {
  c.g.position.set(c.x, 0, c.z); c.g.rotation.y = c.h;
  c.body.rotation.z = THREE.MathUtils.clamp(-c.vl * .012, -.07, .07);
  for (const w of c.wheels) { w.spin.rotation.x -= c.vf * dt / .37; if (w.front) w.piv.rotation.y = c.steer * .45; }
  c.ref.g.position.set(c.x, 0, c.z); c.ref.g.rotation.y = c.h;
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
$('paint').onclick = e => { const b = e.target.closest('button'); if (!b) return; myColor = b.dataset.c; store.set('sr-color', myColor); me.paint.color.set(myColor); document.querySelectorAll('#paint button').forEach(x => x.setAttribute('aria-pressed', x === b)); };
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
{ const g = mb.getContext('2d'); g.fillStyle = '#2a2448'; g.fillRect(0, 0, 300, 300); g.fillStyle = '#0e0b1e'; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const cx = (i - (N - 1) / 2) * P, cz = (j - (N - 1) / 2) * P; g.fillRect(mx(cx - 20), mx(cz - 20), B * MS, B * MS); } }
function drawMap() {
  mc.clearRect(0, 0, 300, 300); mc.drawImage(mb, 0, 0);
  const t = race.track; if (!t) return;
  mc.strokeStyle = 'rgba(255,46,136,.85)'; mc.lineWidth = 6; mc.lineJoin = 'round'; mc.beginPath();
  t.cps.forEach((c, i) => i ? mc.lineTo(mx(c[0]), mx(c[1])) : mc.moveTo(mx(c[0]), mx(c[1]))); if (t.loop) mc.closePath(); mc.stroke();
  if (!race.finished) { const n = t.cps[nextIdx()]; mc.fillStyle = '#2ef2ff'; mc.beginPath(); mc.arc(mx(n[0]), mx(n[1]), 9, 0, 7); mc.fill(); }
  for (const r of remotes.values()) { mc.fillStyle = r.car.paint.color.getStyle(); mc.beginPath(); mc.arc(mx(r.car.x), mx(r.car.z), 7, 0, 7); mc.fill(); }
  mc.save(); mc.translate(mx(me.x), mx(me.z)); mc.rotate(-me.h); mc.fillStyle = '#fff'; mc.beginPath(); mc.moveTo(0, -13); mc.lineTo(9, 10); mc.lineTo(-9, 10); mc.fill(); mc.restore();
}

// ================= main loop =================
const camPos = new THREE.Vector3(0, 6, 200), look = new THREE.Vector3();
let last = performance.now(), time = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (t - last) / 1000); last = t; time += dt;
  const now = performance.now();
  if (race.on) {
    const left = race.t0 - now;
    const go = left <= 0;
    step(me, go ? K : {}, dt);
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
      sync(c, dt);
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
  me.tail.color.set(K.down && race.on ? 0xff4050 : 0xb01020);
  if (me.ug) me.ug.material.opacity = .42 + .1 * Math.sin(time * 4);
  beaconMat.opacity = .5 + .5 * Math.sin(time * 3);
  gateGlow.material.opacity = .4 + .2 * Math.sin(time * 5);
  // camera
  const hx = -Math.sin(me.h), hz = -Math.cos(me.h), sp = Math.abs(me.vf);
  if (!race.on) { const a = time * .15; camPos.set(me.x + Math.sin(a) * 11, 3.2, me.z + Math.cos(a) * 11); look.set(me.x, 1, me.z); }
  else { const back = 8.5 + sp * .03; camPos.lerp(new THREE.Vector3(me.x - hx * back, 3.1 + sp * .012, me.z - hz * back), 1 - Math.exp(-6 * dt)); look.set(me.x + hx * 5, 1.1, me.z + hz * 5); }
  cam.position.copy(camPos); cam.lookAt(look);
  const fov = 62 + Math.min(18, sp * .28); if (Math.abs(cam.fov - fov) > .05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); }
  // rain
  for (let i = 0; i < RN; i++) { const o = i * 6; let y = rp[o + 1] - 38 * dt; if (y < 0) { rp[o] = cam.position.x + (Math.random() - .5) * 90; rp[o + 2] = cam.position.z + (Math.random() - .5) * 90; y = 18 + Math.random() * 12; } rp[o + 1] = y; rp[o + 3] = rp[o] + .12; rp[o + 4] = y + .9; rp[o + 5] = rp[o + 2]; }
  rg.attributes.position.needsUpdate = true;
  if (comp) comp.render(); else R.render(scene, cam);
}
placeOnGrid(me, TRACKS.circuit, 0); showLine(TRACKS.circuit); gate.visible = false;
requestAnimationFrame(frame);
$('create').disabled = false; $('create').textContent = 'Create a race'; $('join').disabled = false;
if (qcode) $('join').focus();
})();
