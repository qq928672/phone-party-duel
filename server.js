// 中繼伺服器:只管房間與轉發,不懂遊戲規則。
// 大螢幕(host)持有遊戲邏輯;手機(player)只送操作、收狀態。協定說明見 README.md。
import http from 'node:http';
import os from 'node:os';
import dgram from 'node:dgram';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { randomInt, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const THREE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'node_modules', 'three');
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // 去掉容易看錯的 I L O
const DIGITS = '23456789'; // 去掉 0 1
const SLOTS = 2;
const MAX_ROOMS = 500;
const MAX_MSG_PER_SEC = 400;
const MAX_BAD_JOINS = 10;

// 自訂關閉碼:收到這兩個碼的客戶端不應自動重連
const CLOSE_REPLACED = 4001; // 同一身分在別處連上了
const CLOSE_ROOM_GONE = 4002; // 房間已關閉

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ogg': 'audio/ogg',
  '.jpg': 'image/jpeg',
  '.hdr': 'application/octet-stream',
  '.bin': 'application/octet-stream',
};

function send(ws, msg) {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

/** 外部輸入只收字串;惡意物件(例如自訂 toString)直接當空字串。 */
const str = (v) => (typeof v === 'string' ? v : '');

function cleanName(raw, slot) {
  const name = Array.from(str(raw).replace(/[\p{C}\p{Z}]+/gu, ' ').trim()).slice(0, 8).join('');
  return name || `玩家 ${slot + 1}`;
}

/** 找出手機連得到的區網 IP。UDP connect 不會送出封包,只是問作業系統「對外走哪張網卡」。 */
async function lanAddress() {
  const viaRoute = await new Promise((resolve) => {
    const s = dgram.createSocket('udp4');
    const done = (ip) => { try { s.close(); } catch {} resolve(ip); };
    s.once('error', () => done(null));
    try {
      s.connect(53, '8.8.8.8', () => { try { done(s.address().address); } catch { done(null); } });
    } catch { done(null); }
  });
  if (viaRoute && viaRoute !== '0.0.0.0') return viaRoute;
  // 沒有對外路由(例如純區網):挑第一張不是虛擬的網卡
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (/vEthernet|WSL|VirtualBox|VMware|Docker/i.test(name)) continue;
    const hit = list.find((a) => a.family === 'IPv4' && !a.internal);
    if (hit) return hit.address;
  }
  return 'localhost';
}

export function createApp({
  publicUrl = process.env.PUBLIC_URL,
  hostGraceMs = 120_000, // 大螢幕斷線多久後收掉房間
  slotGraceMs = 5_000, // 手機斷線多久後,位子可以讓給別人
  pingMs = 5_000,
} = {}) {
  const rooms = new Map();

  async function baseUrl(req) {
    if (publicUrl) return publicUrl.replace(/\/+$/, '');
    const host = req.headers.host || 'localhost';
    const { hostname, port } = new URL(`http://${host}`);
    // 大螢幕用 localhost 開的話,手機不能用同一個網址,要換成區網 IP
    if (['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
      return `http://${await lanAddress()}${port ? `:${port}` : ''}`;
    }
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
    return `${proto === 'https' ? 'https' : 'http'}://${host}`;
  }

  function newCode() {
    for (;;) {
      const chars = Array.from({ length: 4 }, () => {
        const pool = LETTERS + DIGITS;
        return pool[randomInt(pool.length)];
      });
      chars[1 + randomInt(3)] = DIGITS[randomInt(DIGITS.length)]; // 保證含數字,避免湊成單字
      const code = chars.join('');
      if (!rooms.has(code)) return code;
    }
  }

  function closeRoom(room) {
    clearTimeout(room.hostTimer);
    rooms.delete(room.code);
    for (const p of room.players) p?.ws?.close(CLOSE_ROOM_GONE, 'room closed');
  }

  async function onCreate(ws, req, msg) {
    if (ws.role) return;
    ws.role = 'host';
    const base = await baseUrl(req);
    let room = rooms.get(str(msg.resume?.code));
    const resumed = Boolean(room && room.hostToken === msg.resume.token);
    if (!resumed) {
      if (rooms.size >= MAX_ROOMS) {
        ws.role = null;
        return send(ws, { t: 'error', reason: 'server_full' });
      }
      room = { code: newCode(), hostToken: randomUUID(), host: null, hostTimer: null, players: Array(SLOTS).fill(null) };
      rooms.set(room.code, room);
    }
    const joinUrl = `${base}/play?room=${room.code}`;
    const qrSvg = await QRCode.toString(joinUrl, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
    // await 期間連線可能已斷,或房間已逾時關閉
    if (ws.readyState !== ws.OPEN || !rooms.has(room.code)) {
      if (!resumed) rooms.delete(room.code);
      return ws.close();
    }

    clearTimeout(room.hostTimer);
    const old = room.host;
    room.host = ws;
    ws.room = room;
    old?.close(CLOSE_REPLACED, 'replaced');
    send(ws, {
      t: 'created', code: room.code, token: room.hostToken, resumed, joinUrl, playUrl: `${base}/play`, qrSvg,
      players: room.players.map((p) => p && { name: p.name, connected: Boolean(p.ws) }),
    });
    for (const p of room.players) send(p?.ws, { t: 'host', connected: true });
  }

  function onJoin(ws, msg) {
    if (ws.role) return;
    const code = str(msg.code).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const fail = (reason) => {
      send(ws, { t: 'error', reason });
      ws.badJoins = (ws.badJoins || 0) + 1;
      if (ws.badJoins >= MAX_BAD_JOINS) ws.close(1008, 'too many attempts');
    };
    const room = rooms.get(code);
    if (!room) return fail('no_room');

    // 先認 token(重連),再找空位,最後才接手斷線夠久的位子
    let slot = msg.token ? room.players.findIndex((p) => p && p.token === msg.token) : -1;
    if (slot >= 0) {
      const p = room.players[slot];
      const old = p.ws;
      p.ws = ws;
      if (msg.name) p.name = cleanName(msg.name, slot);
      old?.close(CLOSE_REPLACED, 'replaced');
    } else {
      slot = room.players.findIndex((p) => !p);
      if (slot < 0) slot = room.players.findIndex((p) => !p.ws && Date.now() - p.leftAt >= slotGraceMs);
      if (slot < 0) return fail('full');
      const lastState = room.players[slot]?.lastState ?? null;
      room.players[slot] = { token: randomUUID(), name: cleanName(msg.name, slot), ws, leftAt: 0, lastState };
    }

    const p = room.players[slot];
    ws.role = 'player';
    ws.room = room;
    ws.slot = slot;
    send(ws, { t: 'joined', code, slot, token: p.token, name: p.name, host: Boolean(room.host) });
    if (p.lastState) send(ws, { t: 'state', d: p.lastState });
    send(room.host, { t: 'player', slot, name: p.name, connected: true });
  }

  function onMessage(ws, req, data) {
    const now = Date.now();
    if (now - (ws.windowStart || 0) > 1000) { ws.windowStart = now; ws.count = 0; }
    if (++ws.count > MAX_MSG_PER_SEC) return ws.close(1008, 'rate limit');

    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.t === 'ping') return send(ws, { t: 'pong' });
    if (msg.t === 'create') return onCreate(ws, req, msg).catch(() => ws.close(1011, 'create failed'));
    if (msg.t === 'join') return onJoin(ws, msg);

    const { room } = ws;
    if (!room) return;
    if (ws.role === 'player' && msg.t === 'input') {
      if (room.players[ws.slot]?.ws === ws) send(room.host, { t: 'input', slot: ws.slot, d: msg.d });
    } else if (ws.role === 'host' && room.host === ws && (msg.t === 'state' || msg.t === 'fx' || msg.t === 'view')) {
      room.players.forEach((p, slot) => {
        if (!p || (msg.to !== 'all' && msg.to !== slot)) return;
        if (msg.t === 'state') p.lastState = msg.d; // 留底,重連時補送
        if (msg.t === 'view' && p.ws?.bufferedAmount > 48 * 1024) return; // 網路塞住就丟掉舊畫面,不要越積越慢
        send(p.ws, { t: msg.t, d: msg.d });
      });
    }
  }

  function onClose(ws) {
    const { room } = ws;
    if (!room) return;
    if (ws.role === 'host' && room.host === ws) {
      room.host = null;
      for (const p of room.players) send(p?.ws, { t: 'host', connected: false });
      room.hostTimer = setTimeout(() => closeRoom(room), hostGraceMs);
      room.hostTimer.unref();
    } else if (ws.role === 'player') {
      const p = room.players[ws.slot];
      if (p?.ws !== ws) return; // 已被新連線取代
      p.ws = null;
      p.leftAt = Date.now();
      send(room.host, { t: 'player', slot: ws.slot, name: p.name, connected: false });
    }
  }

  const server = http.createServer(async (req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { pathname = '/404'; }
    if (pathname === '/') pathname = '/host.html';
    else if (pathname === '/play' || pathname === '/play/') pathname = '/controller.html';
    // /vendor/three/… 直接取自 node_modules,不必另外打包
    const vendor = pathname.startsWith('/vendor/three/');
    const root = vendor ? THREE_DIR : PUBLIC_DIR;
    const file = path.join(root, vendor ? pathname.slice('/vendor/three'.length) : pathname);
    const type = TYPES[path.extname(file)];
    try {
      if (!type || !file.startsWith(root + path.sep)) throw new Error('not found');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': type, 'cache-control': vendor || pathname.startsWith('/assets/') ? 'max-age=86400' : 'no-cache', 'x-content-type-options': 'nosniff' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('找不到這個頁面');
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
  wss.on('error', () => {}); // 監聽錯誤由 http server 統一處理
  wss.on('connection', (ws, req) => {
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (data) => onMessage(ws, req, data));
    ws.on('close', () => onClose(ws));
  });

  // 手機鎖屏或離開 Wi-Fi 時 TCP 不會馬上斷,靠 ping 才抓得到
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, pingMs);
  heartbeat.unref();

  return {
    server,
    rooms,
    close() {
      clearInterval(heartbeat);
      for (const room of rooms.values()) clearTimeout(room.hostTimer);
      for (const ws of wss.clients) ws.terminate();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const { server } = createApp();
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') console.error(`連接埠 ${port} 已被占用。請關掉另一個視窗,或改用別的埠:$env:PORT=3001; npm start`);
    else console.error(err);
    process.exit(1);
  });
  server.listen(port, async () => {
    console.log(`大螢幕請開:http://localhost:${port}`);
    console.log(`手機請開:  http://${await lanAddress()}:${port}/play`);
  });
}
