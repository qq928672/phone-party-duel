import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { createApp } from '../server.js';

async function setup(t, opts = {}) {
  const app = createApp({ publicUrl: 'http://party.test', ...opts });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const { port } = app.server.address();
  t.after(() => app.close());
  const client = async (first) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const inbox = [];
    let wake = () => {};
    ws.on('message', (d) => { inbox.push(JSON.parse(d)); wake(); });
    await once(ws, 'open');
    const c = {
      ws, inbox,
      send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
      async next(type) {
        const deadline = Date.now() + 2000;
        for (;;) {
          const i = inbox.findIndex((m) => m.t === type);
          if (i >= 0) return inbox.splice(i, 1)[0];
          if (Date.now() > deadline) throw new Error(`等不到 ${type}`);
          await Promise.race([new Promise((r) => { wake = r; }), new Promise((r) => setTimeout(r, 50))]);
        }
      },
    };
    if (first) c.send(first);
    return c;
  };
  const room = async () => {
    const host = await client({ t: 'create' });
    return { host, info: await host.next('created') };
  };
  return { app, port, client, room };
}

test('建立房間:4 碼代碼、QR Code、加入網址', async (t) => {
  const { room } = await setup(t);
  const { info } = await room();
  assert.match(info.code, /^[A-HJKMNP-Z2-9]{4}$/);
  assert.match(info.code, /\d/);
  assert.equal(info.joinUrl, `http://party.test/play?room=${info.code}`);
  assert.match(info.qrSvg, /^<svg/);
});

test('手機操作只轉給自己房間的大螢幕;狀態推播給指定手機', async (t) => {
  const { room, client } = await setup(t);
  const a = await room(), b = await room();
  const p1 = await client({ t: 'join', code: a.info.code.toLowerCase(), name: '小明' });
  const p2 = await client({ t: 'join', code: a.info.code });
  assert.equal((await p1.next('joined')).slot, 0);
  assert.equal((await p2.next('joined')).slot, 1);
  assert.deepEqual(await a.host.next('player'), { t: 'player', slot: 0, name: '小明', connected: true });
  p2.send({ t: 'input', d: { k: 'gesture', g: 'up' } });
  assert.deepEqual(await a.host.next('input'), { t: 'input', slot: 1, d: { k: 'gesture', g: 'up' } });
  a.host.send({ t: 'state', to: 1, d: { prompt: '換你發球' } });
  assert.equal((await p2.next('state')).d.prompt, '換你發球');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(p1.inbox.length, 0);
  assert.equal(b.host.inbox.length, 0);
});

test('第三人進不來;代碼錯誤有明確原因', async (t) => {
  const { room, client } = await setup(t);
  const { info } = await room();
  for (let i = 0; i < 2; i++) await (await client({ t: 'join', code: info.code })).next('joined');
  assert.equal((await (await client({ t: 'join', code: info.code })).next('error')).reason, 'full');
  assert.equal((await (await client({ t: 'join', code: 'ZZZZ' })).next('error')).reason, 'no_room');
});

test('手機斷線重連:拿回原位並補送最後狀態', async (t) => {
  const { room, client } = await setup(t);
  const { host, info } = await room();
  const p = await client({ t: 'join', code: info.code, name: '阿華' });
  const seat = await p.next('joined');
  await host.next('player');
  host.send({ t: 'state', to: 'all', d: { phase: 'play' } });
  await p.next('state');
  p.ws.terminate();
  assert.equal((await host.next('player')).connected, false);
  const back = await client({ t: 'join', code: info.code, token: seat.token });
  const again = await back.next('joined');
  assert.equal(again.slot, 0);
  assert.equal(again.name, '阿華');
  assert.equal((await back.next('state')).d.phase, 'play');
  assert.equal((await host.next('player')).connected, true);
});

test('離開夠久的位子可以讓給別人', async (t) => {
  const { room, client } = await setup(t, { slotGraceMs: 80 });
  const { host, info } = await room();
  const p = await client({ t: 'join', code: info.code });
  await (await client({ t: 'join', code: info.code })).next('joined');
  p.ws.terminate();
  await host.next('player'); await host.next('player'); await host.next('player');
  assert.equal((await (await client({ t: 'join', code: info.code })).next('error')).reason, 'full');
  await new Promise((r) => setTimeout(r, 100));
  assert.equal((await (await client({ t: 'join', code: info.code })).next('joined')).slot, 0);
});

test('大螢幕重新整理:用 token 拿回同一房間;沒回來就關房', async (t) => {
  const { app, room, client } = await setup(t, { hostGraceMs: 120 });
  const { host, info } = await room();
  const p = await client({ t: 'join', code: info.code, name: 'A' });
  await p.next('joined');
  host.ws.terminate();
  assert.equal((await p.next('host')).connected, false);
  const back = await client({ t: 'create', resume: { code: info.code, token: info.token } });
  const again = await back.next('created');
  assert.equal(again.code, info.code);
  assert.deepEqual(again.players, [{ name: 'A', connected: true }, null]);
  assert.equal((await p.next('host')).connected, true);

  const thief = await client({ t: 'create', resume: { code: info.code, token: 'wrong' } });
  assert.notEqual((await thief.next('created')).code, info.code);

  back.ws.terminate();
  const [code] = await once(p.ws, 'close');
  assert.equal(code, 4002);
  assert.equal(app.rooms.has(info.code), false);
});

test('垃圾訊息不會讓伺服器當掉;手機不能冒充大螢幕', async (t) => {
  const { room, client } = await setup(t);
  const { host, info } = await room();
  const p = await client();
  for (const m of ['{', 'null', '[]', '1', '{"t":"input"}', '{"t":"join","code":{"toString":1}}']) p.send(m);
  await p.next('error');
  p.send({ t: 'join', code: info.code, name: { toString: 1 } });
  await new Promise((r) => setTimeout(r, 50));
  const bad = await client({ t: 'create', resume: { code: { toString: 1 } } });
  await bad.next('created');
  const q = await client({ t: 'join', code: info.code });
  await q.next('joined');
  q.send({ t: 'state', to: 'all', d: 'hack' });
  q.send({ t: 'ping' });
  await q.next('pong');
  assert.equal(q.inbox.filter((m) => m.t === 'state').length, 0);
  assert.equal(host.ws.readyState, 1);
});

test('靜態檔案:頁面拿得到,專案內其他檔案拿不到', async (t) => {
  const { port } = await setup(t);
  const get = (p) => fetch(`http://127.0.0.1:${port}${p}`);
  assert.equal((await get('/')).status, 200);
  assert.match(await (await get('/play?room=A8K2')).text(), /控制器/);
  assert.equal((await get('/match.js')).status, 200);
  assert.equal((await get('/vendor/three/build/three.module.js')).status, 200);
  assert.equal((await get('/assets/audio/bell.ogg')).headers.get('content-type'), 'audio/ogg');
  for (const p of ['/vendor/three/..%2fws/index.js', '/vendor/three/package.json', '/..%2fserver.js', '/%2e%2e/package.json', '/..%5cserver.js', '/nope']) assert.equal((await get(p)).status, 404, p);
});
