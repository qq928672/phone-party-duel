import test from 'node:test';
import assert from 'node:assert/strict';
import { Practice, STEPS } from '../public/practice.js';
import { RANGE } from '../public/games/pingpong.js';

const DT = 1 / 120;
/** play(p): 每一格由「玩家」決定要做什麼。 */
function run(id, slot, play, limit = 90) {
  const p = new Practice(id, slot), seen = new Set();
  for (let t = 0; t < limit && !p.finished; t += DT) { seen.add(p.at); play(p, t); p.tick(DT); }
  assert.ok(p.finished, `${id} 卡在第 ${p.at + 1} 步 (${p.count}/${p.step.goal})`);
  assert.equal(seen.size, STEPS[id].length);
}

for (const slot of [0, 1]) {
  test(`練習:桌球照著教學做,每一步都過得了(${slot ? '藍' : '紅'}方)`, () => {
    let y = 0;
    run('pingpong', slot, (p) => {
      const g = p.game;
      if (p.phone.serving) return p.input({ k: 'gesture', pad: 'r', g: 'tap' });
      if (!g.path || g.path.shooter === slot) { y = 0; return; }
      const gap = g.path.tc - g.path.t, near = gap < 0.12, { want } = p.step;
      if (near && want === 'hard') y = Math.min(0.5, y + 0.07);
      if (near && want === 'drop') y = Math.max(-0.5, y - 0.07);
      const w = g.path.wb + (near && want === 'side' ? Math.max(0, 0.12 - gap) * 1.2 : 0);
      p.input({ k: 'aim', x: w / RANGE, y });
    });
  });
  test(`練習:羽球提早滑也接得到,每一步都過得了(${slot ? '藍' : '紅'}方)`, () => {
    run('badminton', slot, (p) => {
      const g = p.game, s = slot ? 1 : -1;
      if (p.phone.serving) return p.input({ k: 'gesture', pad: 'r', g: 'up' });
      if (g.coming(slot) && g.shuttle.x * s > 0.3 && !g.players[slot].want && g.players[slot].cd <= 0) p.input({ k: 'gesture', pad: 'r', g: p.step.want });
    });
  });
  test(`練習:拳擊照著教學做,每一步都過得了(${slot ? '藍' : '紅'}方)`, () => {
    let last = -1;
    run('boxing', slot, (p, t) => {
      const { want } = p.step;
      p.input({ k: 'hold', pad: 'l', on: want === 'block' });
      if (t - last < 0.7 || want === 'block') return;
      last = t;
      const g = { straight: 'tap', body: 'down', upper: 'up', dodge: slot ? 'right' : 'left' }[want];
      p.input({ k: 'gesture', pad: Math.floor(t / 0.7) % 2 ? 'l' : 'r', g });
    });
  });
}

test('練習:什麼都不做不會自己過關,也不會結束或出錯', () => {
  for (const id of Object.keys(STEPS)) {
    const p = new Practice(id, 0);
    for (let t = 0; t < 40; t += DT) p.tick(DT);
    assert.equal(p.at, 0);
    assert.equal(p.count, 0);
  }
});
