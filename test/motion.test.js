// 穿模檢查:讓電腦對打,逐格量手、手肘、球拍陷進身體、對手、球桌、球網的深度(公尺)。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const ctx = new Proxy({}, { get: (_, k) => (k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx, width: 0, height: 0 }) };

const { Athlete } = await import('../public/stage/athlete.js');
const { Motion } = await import('../public/stage/motion.js');
const { depth } = await import('../public/stage/solid.js');
const { GAMES } = await import('../public/match.js');
const { Bot } = await import('../public/games/bots.js');
const { TABLE } = await import('../public/games/pingpong.js');
const { COURT } = await import('../public/games/badminton.js');
const GEAR = { pingpong: 'paddle', badminton: 'racket', boxing: 'glove' };

export function measure(id, seconds = 60, seed = 5) {
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const game = GAMES[id].make(), bots = [0, 1].map((s) => new Bot(s, rng, 'hard')), motion = new Motion(), team = [0, 1].map((s) => new Athlete(s, GEAR[id]));
  const worst = {}, sum = {}, frames = {}, miss = [];
  let n = 0;
  const note = (what, d, extra) => { if (d > (worst[what]?.d ?? 0)) worst[what] = { d: +d.toFixed(3), ...extra }; if (d > 0.02) frames[what] = (frames[what] ?? 0) + 1; };
  for (let t = 0; t < seconds && game.winner === null; t += 1 / 60) {
    for (let k = 0; k < 2; k++) {
      bots.forEach((b) => b.step(game, 1 / 120));
      game.step(1 / 120);
      for (const e of game.events.splice(0)) motion.event(e, game);
    }
    motion.step(game, team, 1 / 60, t);
    n++;
    team.forEach((a, slot) => {
      const p = game.players[slot], foe = team[1 - slot], info = { t: +t.toFixed(2), slot, kind: p.act?.kind ?? p.kind, hit: motion.vis[slot].hit?.age?.toFixed(2) };
      if (p.down || game.players[1 - slot].down) return;
      a.arms.forEach((arm, i) => {
        const h = arm.hand.position, r = GEAR[id] === 'glove' ? 0.1 : 0.045;
        for (const c of a.own) {
          note('手進身體', depth(h, r, c), info);
          note('手肘進身體', depth(arm.elbow, 0.03, c), info);
          note('前臂進身體', depth(arm.elbow.clone().lerp(h, 0.5), 0.03, c), info);
        }
        if (id === 'boxing') {
          const w = arm.hand.getWorldPosition(new THREE.Vector3());
          for (const c of foe.solids('body')) note('拳套進對手', depth(w, 0.112, c), info);
          foe.arms.forEach((o) => note('拳套互穿', 0.2 - w.distanceTo(o.hand.getWorldPosition(new THREE.Vector3())), info));
        }
      });
      note('兩手互穿', (GEAR[id] === 'glove' ? 0.2 : 0.09) - a.arms[0].hand.position.distanceTo(a.arms[1].hand.position), info);
      if (a.tipLength) {
        const tip = a.tool.localToWorld(new THREE.Vector3(0, a.tipLength, 0)), local = a.tool.position.clone().addScaledVector(a.grip, a.tipLength), hand = a.arms[0].hand.getWorldPosition(new THREE.Vector3());
        for (const c of [...a.own, ...a.legSolids]) note('球拍進身體', depth(local, 0.075, c), info);
        note('球拍碰另一手', 0.1 - local.distanceTo(a.arms[1].hand.position), info);
        if (id === 'pingpong') for (const [q, r] of [[tip, 0.09], [hand, 0.045]]) if (Math.abs(q.x) < TABLE.half + r && q.y > TABLE.h - 0.12) note('球拍或手進球桌', Math.min(TABLE.h + r - q.y, TABLE.half + r - Math.abs(q.x)), info);
        if (id === 'badminton') { if (tip.y < COURT.net) note('球拍過網', 0.05 - tip.x * (slot ? 1 : -1), info); note('球拍進地板', 0.1 - tip.y, info); }
        const { hit } = motion.vis[slot];
        if (hit && hit.age < 0.02) miss.push(tip.distanceTo(new THREE.Vector3(hit.x * (slot ? -1 : 1) + p.x, hit.y + (p.y || 0), hit.ball.z)));
      }
      if (id === 'pingpong') a.legs.forEach((leg) => { const w = a.body.localToWorld(leg.foot.position.clone()); note('腳進桌腳', 0.1 - Math.abs(Math.abs(w.x) + -0.92) - (Math.abs(w.x) > 1.05 ? 1 : 0), info); });
    });
    if (id === 'boxing') { const f = team.map((a) => a.legs.map((l) => a.body.localToWorld(l.foot.position.clone()))); for (const u of f[0]) for (const w of f[1]) if (Math.abs(u.z - w.z) < 0.1) note('腳踩到對方', 0.3 - Math.abs(w.x - u.x), {}); note('頭相撞', 0.3 - team[0].head.getWorldPosition(new THREE.Vector3()).distanceTo(team[1].head.getWorldPosition(new THREE.Vector3())), {}); }
  }
  miss.sort((x, y) => x - y);
  return { worst, frames, n, miss: miss.length ? { median: +miss[miss.length >> 1].toFixed(3), max: +miss.at(-1).toFixed(3) } : null, score: game.score };
}
if (process.argv.includes('--show')) for (const id of Object.keys(GEAR)) console.log(id, JSON.stringify(measure(id), null, 1));

for (const [id, limit] of [['pingpong', 0.03], ['badminton', 0.075], ['boxing', 0.075]]) {
  test(`${GAMES[id].name}:手、手肘、球拍不穿模`, () => {
    for (const seed of [5, 77]) {
      const { worst, miss } = measure(id, 30, seed);
      for (const [what, w] of Object.entries(worst)) assert.ok(w.d <= limit, `${what} 陷進 ${w.d} m ${JSON.stringify(w)}`);
      if (miss) assert.ok(miss.max < 0.12, `拍面離球 ${miss.max} m`);
    }
  });
}

test('桌球:球飛過身體之後就打不到', () => {
  const g = GAMES.pingpong.make(), step = (n) => { for (let i = 0; i < n; i++) g.step(1 / 120); };
  g.input(0, { k: 'gesture', g: 'tap' });
  g.shoot(0, { x: -1.6, z: 1.3 }, 'smash', 1.12); // 快速殺球飛向右邊選手
  g.input(1, { k: 'aim', x: 1, y: 0 }); // 拍子在旁邊,接不到
  while (g.path.t <= g.path.tc || g.ball().x <= g.players[1].x) step(1);
  g.events.length = 0;
  g.input(1, { k: 'aim', x: 0, y: 0 });
  step(30);
  assert.equal(g.path.shooter, 0);
  assert.ok(!g.events.some((e) => e.e === 'hit' || e.e === 'smash'));
});
