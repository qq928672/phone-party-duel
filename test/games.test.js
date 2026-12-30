import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, Match } from '../public/match.js';
import { Bot } from '../public/games/bots.js';
import { PingPong, TABLE, RANGE } from '../public/games/pingpong.js';
import { solveShot, COURT } from '../public/games/badminton.js';
import { Boxing } from '../public/games/boxing.js';
import { Darts, scoreAt, award } from '../public/games/darts.js';

const DT = 1 / 120;
function rng(seed) { // mulberry32
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

for (const id of Object.keys(GAMES)) {
  test(`${id}: 電腦互打 60 場都會分出勝負,且兩邊勝率接近`, (t) => {
    const wins = [0, 0];
    let time = 0;
    let hits = 0;
    for (let seed = 0; seed < 60; seed++) {
      const g = GAMES[id].make();
      const bots = [new Bot(0, rng(seed)), new Bot(1, rng(seed + 1000))];
      let n = 0;
      while (g.winner === null) {
        assert.ok(n++ < 120 * 900, '超過 15 分鐘還沒結束');
        bots.forEach((b) => b.step(g, DT));
        g.step(DT);
        hits += g.events.splice(0).filter((e) => ['hit', 'smash', 'punch'].includes(e.e)).length;
      }
      wins[g.winner]++;
      time += n * DT;
    }
    t.diagnostic(`勝場 ${wins.join(':')},平均 ${(time / 60).toFixed(0)} 秒,平均擊中 ${(hits / 60).toFixed(0)} 次`);
    assert.ok(Math.min(...wins) >= 15, `勝率偏一邊 ${wins}`);
  });
}

test('桌球:每種球路都過網,且落在對方桌面', () => {
  for (const kind of ['drive', 'lob', 'drop', 'smash', 'pop']) {
    for (const rally of [0, 10, 40]) {
      for (const from of [{ x: -1.62, z: 1.02 }, { x: -0.8, z: 0.85 }, { x: -1.9, z: 1.4 }]) {
        const g = new PingPong();
        g.rally = rally;
        g.shoot(0, from, kind, 1);
        const [a, b] = g.path.segs;
        const tn = -a.x0 / a.vx;
        assert.ok(a.z0 + a.vz * tn - (a.g * tn * tn) / 2 > TABLE.h + TABLE.net, `${kind} 掛網`);
        assert.ok(b.x0 > 0 && b.x0 < TABLE.half);
      }
    }
  }
});

test('桌球:拍子在球的位置就會自動打回去,不在就漏接;往旁邊揮球就往旁邊去', () => {
  const at = (x) => ({ k: 'aim', x: x / RANGE, y: 0 });
  const g = new PingPong();
  g.input(0, { k: 'gesture', g: 'tap' });
  assert.equal(g.path.shooter, 0);
  g.input(1, at(g.path.wb));
  while (g.path.shooter === 0) g.step(DT);
  const hit = g.events.find((e) => e.e === 'hit' && e.slot === 1);
  assert.equal(hit.perfect, true);
  g.input(0, at(g.path.wb > 0 ? -0.5 : 0.5));
  while (g.state === 'rally') g.step(DT);
  assert.deepEqual(g.score, [0, 1]);

  const side = (dir) => { // 快到時往旁邊揮
    const q = new PingPong();
    q.input(0, { k: 'gesture', g: 'tap' });
    q.input(1, at(q.path.wb));
    while (q.path.tc - q.path.t > 0.03) q.step(DT);
    q.input(1, at(q.path.wb + dir * 0.12));
    while (q.path.shooter === 0) q.step(DT);
    return q.path.wb;
  };
  assert.ok(side(1) > side(-1) + 0.4);
});

test('桌球:往前快滑是強力球,先按好的球路會用在下一拍', () => {
  const play = (before) => {
    const g = new PingPong();
    g.input(0, { k: 'gesture', g: 'tap' });
    g.input(1, { k: 'aim', x: g.path.wb / RANGE, y: 0 });
    before(g);
    while (g.path.shooter === 0) { if (g.path.tc - g.path.t < 0.1) g.flicking?.(); g.step(DT); }
    return g;
  };
  const plain = play(() => {});
  const hard = play((g) => { let y = -0.4; g.flicking = () => g.input(1, { k: 'aim', x: g.path.wb / RANGE, y: (y = Math.min(0, y + 0.08)) }); }); // 滑完停住,球才到
  assert.equal(hard.events.at(-1).text, '強力!');
  assert.ok(hard.path.tc < plain.path.tc);
  const lob = play((g) => g.input(1, { k: 'gesture', g: 'up' }));
  assert.equal(lob.players[1].kind, 'lob');
  assert.equal(lob.players[1].next, null);
});

test('桌球:反應慢半拍的新手,也能跟簡單電腦打得有來有往', (t) => {
  let mine = 0, total = 0, returns = 0;
  for (let i = 0; i < 30; i++) {
    const g = new PingPong(), bot = new Bot(1, rng(i), 'easy'), r = rng(i + 77);
    let path = null, wait = 0, goal = 0, w = 0;
    while (g.winner === null) {
      bot.step(g, DT);
      if (g.state === 'serve' && g.server === 0 && g.timer < 7) g.input(0, { k: 'gesture', g: 'tap' });
      if (g.path && g.path !== path && g.path.shooter === 1) { path = g.path; wait = 0.3 + r() * 0.25; goal = path.wb + (r() + r() - 1) * 0.4; }
      if ((wait -= DT) < 0) w += Math.max(-1.6 * DT, Math.min(1.6 * DT, goal - w));
      g.input(0, { k: 'aim', x: w / RANGE, y: 0 });
      g.step(DT);
      returns += g.events.splice(0).filter((e) => (e.e === 'hit' || e.e === 'smash') && e.slot === 0).length;
    }
    mine += g.score[0]; total += g.score[0] + g.score[1];
  }
  t.diagnostic(`新手得分率 ${((mine / total) * 100).toFixed(0)}%,每分平均擊球 ${(returns / total).toFixed(1)} 次`);
  assert.ok(mine / total > 0.35 && mine / total < 0.95);
});

test('羽球:從場上任何合理位置擊球,都過網且界內', () => {
  for (const kind of ['clear', 'drive', 'drop', 'smash', 'serve']) {
    for (let x = -5; x <= -0.2; x += 0.4) {
      for (const z of [0.5, 1, 1.6, 2.2, 3]) {
        const s = solveShot(kind, x, z);
        const b = { x, z, vx: s.speed * Math.cos(s.angle), vz: s.speed * Math.sin(s.angle) };
        let net = null;
        while (b.z > 0) {
          const v = Math.hypot(b.vx, b.vz), px = b.x;
          b.vx -= 0.25 * v * b.vx * DT;
          b.vz -= (9 + 0.25 * v * b.vz) * DT;
          b.x += b.vx * DT;
          b.z += b.vz * DT;
          if (px < 0 && b.x >= 0) net = b.z;
        }
        const label = `${kind} x=${x.toFixed(1)} z=${z} → 落點 ${b.x.toFixed(2)} 過網 ${net?.toFixed(2)}`;
        assert.ok(net > COURT.net, label);
        assert.ok(b.x > 0 && b.x < COURT.half, label);
      }
    }
  }
});

function fight() {
  const g = new Boxing();
  while (g.state !== 'fight') g.step(DT);
  return g;
}
const run = (g, s) => { for (let t = 0; t < s; t += DT) g.step(DT); };

test('拳擊:防禦擋直拳、擋不住腹拳;後仰閃直拳、閃不掉腹拳', () => {
  let g = fight();
  g.input(1, { k: 'hold', pad: 'l', on: true });
  g.input(0, { k: 'gesture', pad: 'r', g: 'tap' });
  run(g, 0.6);
  assert.ok(g.players[1].hp > 98);
  g.input(0, { k: 'gesture', pad: 'r', g: 'down' });
  run(g, 0.6);
  assert.ok(g.players[1].hp < 93);

  g = fight();
  g.input(0, { k: 'gesture', pad: 'l', g: 'tap' });
  g.input(1, { k: 'gesture', pad: 'l', g: 'right' });
  run(g, 0.3);
  assert.equal(g.players[1].hp, 100);

  g = fight();
  g.input(0, { k: 'gesture', pad: 'l', g: 'down' });
  g.input(1, { k: 'gesture', pad: 'l', g: 'right' });
  run(g, 0.3);
  assert.ok(g.players[1].hp < 100);
});

test('拳擊:同一刻出拳會互毆,不偏袒 1P', () => {
  const g = fight();
  for (const s of [0, 1]) g.input(s, { k: 'gesture', pad: 'r', g: 'tap' });
  run(g, 0.4);
  assert.equal(g.players[0].hp, 91);
  assert.equal(g.players[1].hp, 91);
});

test('流程:雙方準備才開打;斷線暫停,回來先倒數', () => {
  const m = new Match();
  m.setPlayer(0, 'A', true);
  m.input(0, { k: 'ready', on: true });
  m.step(DT);
  assert.equal(m.phase, 'lobby');
  m.setPlayer(1, 'B', true);
  m.input(1, { k: 'pick', game: 'boxing' });
  assert.equal(m.players[0].ready, false);
  m.input(1, { k: 'pick', game: '__proto__' });
  assert.equal(m.gameId, 'boxing');
  for (const s of [0, 1]) m.input(s, { k: 'ready', on: true });
  m.step(DT);
  assert.equal(m.phase, 'countdown');
  for (let i = 0; i < 400; i++) m.step(DT);
  assert.equal(m.phase, 'play');
  m.setPlayer(1, 'B', false);
  assert.equal(m.paused, true);
  const { timer } = m.game;
  m.step(DT);
  assert.equal(m.game.timer, timer);
  m.setPlayer(1, 'B', true);
  assert.equal(m.phase, 'countdown');
});

test('流程:亂七八糟的輸入不會弄壞比賽', () => {
  const m = new Match();
  m.setPlayer(0, 'A', true);
  m.setPlayer(1, 'B', true);
  m.pick('badminton');
  for (const s of [0, 1]) m.input(s, { k: 'ready', on: true });
  for (let i = 0; i < 400; i++) m.step(DT);
  for (const d of [null, 5, 'x', {}, { k: 'aim', x: 'NaN', y: null }, { k: 'aim', x: 1e9, y: -1e9 }, { k: 'stick', x: 1e9 }, { k: 'gesture', g: 'constructor' }]) m.input(0, d);
  for (let i = 0; i < 200; i++) m.step(DT);
  assert.ok(Number.isFinite(m.game.players[0].x) && Math.abs(m.game.players[0].x) <= 5);
});

test('單人模式:選電腦後只要自己準備就開打;真人入場直接接手', () => {
  const m = new Match();
  m.setPlayer(0, 'A', true);
  m.input(0, { k: 'cpu', level: 'constructor' });
  assert.equal(m.players[1], null);
  m.input(0, { k: 'cpu', level: 'easy' });
  m.input(0, { k: 'pick', game: 'badminton' });
  m.input(0, { k: 'ready', on: true });
  for (let i = 0; i < 400; i++) m.step(DT);
  assert.equal(m.phase, 'play');
  for (let i = 0; i < 120 * 60 && m.game && m.game.score[1] === 0; i++) m.step(DT);
  assert.ok(m.game.score[1] > 0, '真人不動,電腦應該會得分');
  m.setPlayer(1, 'B', true);
  assert.equal(m.phase, 'countdown');
  assert.equal(m.bot, null);
  m.toLobby();
  m.input(0, { k: 'cpu', level: 'hard' });
  assert.equal(m.players[1].name, 'B', '不能把真人換成電腦');
});

for (const id of Object.keys(GAMES)) {
  test(`${id}: 難度有差,困難 > 普通 > 簡單`, (t) => {
    const rate = (strong, weak) => {
      let wins = 0;
      for (let i = 0; i < 60; i++) {
        const g = GAMES[id].make(), s = i % 2; // 左右輪流,抵消場地因素
        const bots = [new Bot(s, rng(i), strong), new Bot(1 - s, rng(i + 500), weak)];
        while (g.winner === null) { bots.forEach((b) => b.step(g, DT)); g.step(DT); g.events.length = 0; }
        if (g.winner === s) wins++;
      }
      return wins / 60;
    };
    const a = rate('hard', 'normal'), b = rate('normal', 'easy');
    t.diagnostic(`困難勝普通 ${(a * 100).toFixed(0)}%,普通勝簡單 ${(b * 100).toFixed(0)}%`);
    assert.ok(a > 0.6 && b > 0.6, `${a} ${b}`);
  });
}

test('飛鏢:計分符合正規鏢靶', () => {
  assert.equal(scoreAt(0, 0).points, 50);
  assert.equal(scoreAt(0.07, 0).points, 25);
  assert.equal(scoreAt(0, 0.605).points, 60, '正上方三倍圈是 20 × 3');
  assert.equal(scoreAt(0, 0.98).points, 40);
  assert.equal(scoreAt(0.3, 0).points, 6, '正右是 6');
  assert.equal(scoreAt(0, -0.3).points, 3, '正下是 3');
  assert.equal(scoreAt(-0.3, 0).points, 11, '正左是 11');
  assert.equal(scoreAt(0.03, 0.3).points, 20);
  assert.equal(scoreAt(0.1, 0.3).points, 1, '20 的右邊是 1');
  assert.equal(scoreAt(0.8, 0.8).points, 0);
});

test('飛鏢:沒輪到的人投不了;三鏢後換人;不投會自動射出', () => {
  const g = new Darts(rng(1));
  g.input(1, { k: 'aim', x: 0, y: 0 });
  g.input(1, { k: 'throw' });
  assert.equal(g.state, 'aim');
  g.input(0, { k: 'throw' });
  assert.equal(g.state, 'aim', '還沒按住瞄準就不算投');
  for (let i = 0; i < 3; i++) {
    g.input(0, { k: 'aim', x: 0, y: 0 });
    run(g, 1);
    g.input(0, { k: 'throw' });
    while (g.state !== 'aim') g.step(DT);
  }
  assert.equal(g.turn, 1);
  assert.ok(g.score[0] > 0);
  run(g, 15.1);
  assert.notEqual(g.state, 'aim');
});

test('羽球:只會「看到球靠近就點一下」的新手,也能跟簡單電腦打得有來有往', (t) => {
  let mine = 0, total = 0, returns = 0;
  for (let i = 0; i < 30; i++) {
    const g = GAMES.badminton.make(), bot = new Bot(1, rng(i), 'easy'), r = rng(i + 77);
    let react = 0;
    while (g.winner === null) {
      bot.step(g, DT);
      if (g.state === 'serve' && g.server === 0 && g.timer < 7) g.input(0, { k: 'gesture', g: 'tap' });
      if (g.reachable(0)) { react ||= 0.06 + r() * 0.16; react -= DT; if (react <= 0) { g.input(0, { k: 'gesture', g: 'tap' }); react = 0; } } else react = 0;
      g.step(DT);
      returns += g.events.splice(0).filter((e) => (e.e === 'hit' || e.e === 'smash') && e.slot === 0).length;
    }
    mine += g.score[0]; total += g.score[0] + g.score[1];
  }
  t.diagnostic(`新手得分率 ${((mine / total) * 100).toFixed(0)}%,每分平均擊球 ${(returns / total).toFixed(1)} 次`);
  assert.ok(mine / total > 0.35 && mine / total < 0.95);
});

test('飛鏢:計分螢幕的逐輪紀錄加起來等於總分,獎項判斷正確', () => {
  const g = GAMES.darts.make(), bots = [new Bot(0, rng(5)), new Bot(1, rng(6))];
  while (g.winner === null) { bots.forEach((b) => b.step(g, DT)); g.step(DT); }
  for (const s of [0, 1]) {
    assert.ok(g.log[s].length >= 5 && g.log[s].every((r) => r.length === 3));
    assert.equal(g.log[s].flat().reduce((n, d) => n + d.points, 0), g.score[s]);
  }
  const t20 = scoreAt(0, 0.605), bull = scoreAt(0, 0), one = scoreAt(0.1, 0.3);
  assert.equal(award([t20, t20, t20]), '180 滿分!');
  assert.equal(award([bull, bull, bull]), '三紅心!');
  assert.equal(award([t20, one, one]), '62 分,漂亮!');
  assert.equal(award([one, one, one]), '');
});

test('飛鏢:準心不會一開始就在紅心上,亂按亂放很難中', () => {
  const r = rng(9);
  let bull = 0;
  for (let i = 0; i < 600; i++) {
    const g = new Darts(r);
    assert.ok(Math.hypot(g.players[0].x, g.players[0].y) > 0.3);
    g.input(0, { k: 'aim', x: 0, y: 0 });
    run(g, 0.5 + r());
    g.input(0, { k: 'throw' });
    while (!g.darts.length) g.step(DT);
    if (g.darts[0].seg?.i === -1) bull++;
  }
  assert.ok(bull < 30, `中了 ${bull} 次`);
});

test('手機畫面:現況是純資料、夠小,手機補算後和大螢幕一致', async () => {
  const { snapshot, GAMES: all } = await import('../public/match.js');
  for (const id of Object.keys(all)) {
    const host = all[id].make(), phone = all[id].make(), bots = [new Bot(0), new Bot(1)];
    let biggest = 0;
    for (let i = 0; i < 120 * 40 && host.winner === null; i++) {
      bots.forEach((b) => b.step(host, 1 / 120));
      host.step(1 / 120);
      const events = host.events.splice(0);
      if (i % 6 === 0) {
        const text = JSON.stringify(snapshot({ game: host, phase: 'play', paused: false }, i / 120, events));
        biggest = Math.max(biggest, text.length);
        Object.assign(phone, JSON.parse(text).game);
      } else phone.step(1 / 120);
      phone.events.length = 0;
      if (id === 'pingpong' && i % 6 === 5 && host.path && phone.path && host.path.shooter === phone.path.shooter) assert.ok(Math.abs(host.ball().x - phone.ball().x) < 0.6);
    }
    assert.ok(biggest < 8000, `${id} 一筆 ${biggest} bytes`);
  }
});
