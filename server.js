// Street Race server: serves the game files and relays race data between players.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const ROOTS = [
  ['/vendor/three/', path.join(__dirname, 'node_modules/three/')],
  ['/', path.join(__dirname, 'public/')],
];

const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  if (url === '/health') return res.end('ok');
  if (url === '/') url = '/index.html';
  for (const [prefix, dir] of ROOTS) {
    if (!url.startsWith(prefix)) continue;
    const file = path.normalize(path.join(dir, url.slice(prefix.length)));
    if (!file.startsWith(dir)) break;
    return fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  }
  res.writeHead(404); res.end('Not found');
});

const MAX_PLAYERS = 8;
const FINISH_GRACE_MS = 45000; // others get this long after the winner crosses the line
const rooms = new Map();
let nextId = 1;

function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do { c = Array.from({ length: 4 }, () => A[Math.random() * A.length | 0]).join(''); } while (rooms.has(c));
  return c;
}
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const broadcast = (room, msg) => { const s = JSON.stringify(msg); for (const p of room.players.values()) if (p.ws.readyState === 1) p.ws.send(s); };
const cleanName = n => (String(n || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 16)) || 'Driver';
const cleanColor = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#ff2e88';

function lobbyMsg(room) {
  return {
    t: 'lobby', code: room.code, host: room.host, mode: room.mode, phase: room.phase,
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, inRace: p.inRace })),
  };
}

function joinRoom(ws, room, m) {
  if (room.players.size >= MAX_PLAYERS) return send(ws, { t: 'error', msg: 'This race is full (8 drivers).' });
  ws.room = room;
  room.players.set(ws.id, { id: ws.id, ws, name: cleanName(m.name), color: cleanColor(m.color), state: null, inRace: false, finish: null });
  send(ws, { t: 'welcome', id: ws.id, code: room.code });
  broadcast(room, lobbyMsg(room));
}

function endRace(room) {
  if (room.phase !== 'race') return;
  clearTimeout(room.graceTimer);
  room.phase = 'lobby';
  const list = [...room.players.values()].filter(p => p.inRace)
    .map(p => ({ id: p.id, name: p.name, color: p.color, time: p.finish }))
    .sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
  for (const p of room.players.values()) { p.inRace = false; p.finish = null; p.state = null; }
  broadcast(room, { t: 'results', list });
  broadcast(room, lobbyMsg(room));
}

function checkAllFinished(room) {
  const racers = [...room.players.values()].filter(p => p.inRace);
  if (room.phase === 'race' && racers.every(p => p.finish != null)) endRace(room);
}

function leave(ws) {
  const room = ws.room;
  if (!room) return;
  room.players.delete(ws.id);
  ws.room = null;
  if (!room.players.size) { clearTimeout(room.graceTimer); rooms.delete(room.code); return; }
  if (room.host === ws.id) room.host = room.players.keys().next().value;
  broadcast(room, { t: 'left', id: ws.id });
  broadcast(room, lobbyMsg(room));
  checkAllFinished(room);
}

function handle(ws, m) {
  const room = ws.room;
  switch (m.t) {
    case 'create': {
      if (room) leave(ws);
      const r = { code: makeCode(), host: ws.id, players: new Map(), phase: 'lobby', mode: 'circuit', startAt: 0, graceTimer: null };
      rooms.set(r.code, r);
      return joinRoom(ws, r, m);
    }
    case 'join': {
      if (room) leave(ws);
      const r = rooms.get(String(m.code || '').toUpperCase().trim());
      if (!r) return send(ws, { t: 'error', msg: 'No race with that code. Check it and try again.' });
      return joinRoom(ws, r, m);
    }
    case 'mode':
      if (room && room.host === ws.id && room.phase === 'lobby' && (m.mode === 'circuit' || m.mode === 'sprint')) {
        room.mode = m.mode; broadcast(room, lobbyMsg(room));
      }
      return;
    case 'start': {
      if (!room || room.host !== ws.id || room.phase !== 'lobby') return;
      room.phase = 'race';
      const slots = {};
      let i = 0;
      for (const p of room.players.values()) { p.inRace = true; p.finish = null; p.state = null; slots[p.id] = i++; }
      room.startAt = Date.now() + 4000;
      broadcast(room, { t: 'start', mode: room.mode, slots, in: 4000 });
      broadcast(room, lobbyMsg(room));
      return;
    }
    case 'state': {
      const p = room && room.players.get(ws.id);
      if (!p || !p.inRace || !Array.isArray(m.s) || m.s.length > 8) return;
      if (!m.s.every(v => typeof v === 'number' && Number.isFinite(v))) return;
      p.state = m.s;
      return;
    }
    case 'fx': {
      if (!room || room.phase !== 'race' || !m.fx || typeof m.fx !== 'object') return;
      const out = JSON.stringify({ t: 'fx', from: ws.id, fx: m.fx });
      if (out.length > 400) return;
      for (const p of room.players.values()) if (p.id !== ws.id && p.ws.readyState === 1) p.ws.send(out);
      return;
    }
    case 'hit': {
      const target = room && room.phase === 'race' && room.players.get(m.to);
      if (!target || target.id === ws.id) return;
      send(target.ws, { t: 'hit', from: ws.id, kind: String(m.kind || '').slice(0, 12), x: Number(m.x) || 0, z: Number(m.z) || 0 });
      return;
    }
    case 'finish': {
      const p = room && room.players.get(ws.id);
      if (!p || !p.inRace || p.finish != null || room.phase !== 'race') return;
      p.finish = Math.max(0, Date.now() - room.startAt);
      broadcast(room, { t: 'finish', id: p.id, time: p.finish });
      if (!room.graceTimer) room.graceTimer = setTimeout(() => endRace(room), FINISH_GRACE_MS);
      checkAllFinished(room);
      return;
    }
  }
}

const wss = new WebSocketServer({ server, maxPayload: 4096 });
wss.on('connection', ws => {
  ws.id = nextId++;
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (m && typeof m === 'object') handle(ws, m); });
  ws.on('close', () => leave(ws));
});

// keep connections healthy
setInterval(() => wss.clients.forEach(ws => { if (!ws.alive) return ws.terminate(); ws.alive = false; ws.ping(); }), 20000);

// relay car positions ~15 times a second
setInterval(() => {
  for (const room of rooms.values()) {
    if (room.phase !== 'race') continue;
    const s = [];
    for (const p of room.players.values()) if (p.state) s.push([p.id, ...p.state]);
    if (s.length) broadcast(room, { t: 's', s });
  }
}, 66);

server.listen(PORT, () => console.log(`Street Race running on http://localhost:${PORT}`));
