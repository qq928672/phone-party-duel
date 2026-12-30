// 電腦選手:單人模式的對手,也用在大廳示範畫面與自動測試。
// error: 飛鏢的誤差倍率, reach: 桌球接歪的倍率, run: 跑速, hit: 出手機率, pace: 出拳間隔倍率, guard: 看到對手出拳時的防禦機率
import { RANGE } from './pingpong.js';

export const LEVELS = {
  easy: { name: '簡單', error: 2, reach: 1.02, run: 0.55, hit: 0.72, pace: 2, guard: 0 },
  normal: { name: '普通', error: 1, reach: 0.88, run: 0.9, hit: 0.9, pace: 1, guard: 0 },
  hard: { name: '困難', error: 0.55, reach: 0.72, run: 1, hit: 0.98, pace: 0.75, guard: 0.45 },
};
export class Bot {
  constructor(slot, rng = Math.random, level = 'normal') { this.slot = slot; this.rng = rng; this.skill = LEVELS[level]; this.wait = 0; this.plan = null; this.hold = false; }

  step(game, dt) {
    this.wait -= dt;
    this[game.id](game);
  }

  swipe(game, options, pad = 'r') {
    game.input(this.slot, { k: 'gesture', pad, g: options[Math.floor(this.rng() * options.length)] });
  }

  pingpong(game) {
    if (game.state === 'serve' && game.server === this.slot && game.timer < 7) this.swipe(game, ['right', 'up', 'down']);
    const { path } = game;
    if (game.state !== 'rally' || path.shooter === this.slot) return;
    if (this.plan?.path !== path) {
      const off = (this.rng() + this.rng() - 1) * (0.24 + game.rally * 0.02) * this.skill.reach; // 接歪多少
      this.plan = { path, w: path.wb + off + (this.rng() - 0.5) * 0.16, from: game.players[this.slot].tw };
      this.swipe(game, path.zc > 1.2 ? ['right'] : ['right', 'right', 'right', 'up', 'down']);
    }
    const k = Math.min(1, Math.max(0, path.t / path.tc - 0.25) / 0.6); // 看清楚落點才移動
    game.input(this.slot, { k: 'aim', x: (this.plan.from + (this.plan.w - this.plan.from) * k * k * (3 - 2 * k)) / RANGE, y: 0 });
  }

  badminton(game) {
    const p = game.players[this.slot], s = game.side(this.slot), b = game.shuttle;
    if (game.state === 'serve' && game.server === this.slot && game.timer < 7) this.swipe(game, ['right', 'up']);
    const mine = game.state === 'rally' && game.last !== this.slot;
    const goal = mine ? game.landing + s * 0.25 : s * 2.4;
    const gap = goal - p.x;
    game.input(this.slot, { k: 'stick', x: Math.abs(gap) < 0.08 ? 0 : Math.sign(gap) * this.skill.run, y: 0 });
    if (mine && this.wait <= 0 && b.x * s > 0 && Math.hypot(b.x - (p.x - s * 0.3), b.z - 1.5) < 0.85) {
      this.wait = 0.4;
      if (this.rng() < this.skill.hit) this.swipe(game, b.z > 1.95 ? ['down', 'down', 'up', 'right'] : ['up', 'up', 'down', 'right']);
    }
  }

  boxing(game) {
    const foe = game.players[1 - this.slot].act;
    if (foe && foe !== this.seen) { // 每一拳只判斷一次要不要擋
      this.seen = foe;
      if (this.rng() < this.skill.guard && foe.kind !== 'body') {
        this.hold = true;
        this.wait = 0.35;
        game.input(this.slot, { k: 'hold', pad: 'l', on: true });
      }
    }
    if (this.wait > 0) return;
    this.wait = (0.2 + this.rng() * 0.45) * this.skill.pace;
    if (this.hold) { this.hold = false; game.input(this.slot, { k: 'hold', pad: 'l', on: false }); }
    const r = this.rng();
    if (r < 0.2) { this.hold = true; game.input(this.slot, { k: 'hold', pad: 'l', on: true }); this.wait += 0.4; }
    else if (r < 0.3) this.swipe(game, [this.slot ? 'right' : 'left']);
    else this.swipe(game, ['tap', 'tap', 'tap', 'down', 'up'], this.rng() < 0.6 ? 'l' : 'r');
  }

  darts(game) {
    if (game.turn !== this.slot || game.state !== 'aim') { this.plan = null; return; }
    if (!this.plan) { // 難度決定手指誤差,以及多會抓準心晃到目標的時機
      const goal = this.rng() < 0.5 ? [0, 0.605] : [0, 0], e = 0.2 * this.skill.error, off = () => (this.rng() + this.rng() - 1) * e;
      this.plan = { goal, x: goal[0] + off(), y: goal[1] + off(), late: 2.2 + this.rng() * 1.2 };
      this.wait = 0.5;
    }
    if (this.wait > 0) return;
    const p = game.players[this.slot], { goal, x, y, late } = this.plan, k = Math.min(1, p.hold / 0.6);
    game.input(this.slot, { k: 'aim', x: ((x - p.ox) * k) / game.range, y: ((y - p.oy) * k) / game.range });
    const a = game.aim(), near = Math.hypot(a.x - goal[0], a.y - goal[1]);
    if (p.hold > late || (p.hold > 0.8 && near < 0.035 + 0.05 * this.skill.error)) { game.input(this.slot, { k: 'throw' }); this.plan = null; }
  }
}
