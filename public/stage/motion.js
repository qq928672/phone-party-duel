// 動作:把每一格的姿勢平滑接起來,套到選手身上,並處理兩人之間的碰撞。
import * as poses from './poses.js';
import { TABLE } from '../games/pingpong.js';
import { COURT } from '../games/badminton.js';

const ENV = { pingpong: { table: TABLE }, badminton: { net: COURT.net }, boxing: {} };

export class Motion {
  constructor() { this.reset(); }

  reset() { this.vis = [0, 1].map(() => ({ hit: null, struck: 'head', side: 1, cur: null, wasAir: false, step: 0, walk: 0, v: 0 })); }

  /** 記下擊球點與挨打的部位。 */
  event(ev, game) {
    const boxing = game?.id === 'boxing', racket = game?.id === 'pingpong' || game?.id === 'badminton';
    if (racket && (ev.e === 'hit' || ev.e === 'smash')) {
      const p = game.players[ev.slot];
      this.vis[ev.slot].hit = { age: 0, x: (ev.x - p.x) * (ev.slot ? -1 : 1), y: ev.z - (p.y || 0), z: ev.w ?? 0, ball: { x: ev.x, y: ev.z, z: ev.w ?? 0 } };
    }
    if (boxing && ['punch', 'smash', 'block'].includes(ev.e)) {
      const foe = this.vis[1 - ev.slot];
      foe.struck = ev.z < 1.3 ? 'body' : 'head';
      foe.side = game.players[ev.slot].act?.hand === 'r' ? 1 : -1;
    }
  }

  step(game, athletes, dt, time, party = null) {
    const boxing = game.id === 'boxing';
    this.vis.forEach((vis, slot) => {
      const p = game.players[slot];
      if (vis.hit && (vis.hit.age += dt) > poses.SWING) vis.hit = null;
      if (dt > 0 && !boxing) {
        const v = vis.px === undefined ? 0 : (p.x - vis.px) / dt;
        vis.v += (v - vis.v) * Math.min(1, dt * 20);
        vis.walk += Math.abs(p.x - (vis.px ?? p.x));
        vis.px = p.x;
      }
      const pose = poses[game.id](game, slot, vis, time);
      if (party === slot) poses.cheer(pose, time);
      vis.cur ??= { ...pose };
      const { cur } = vis;
      const k = 1 - Math.exp(-(vis.hit || p.act || p.live ? 42 : p.recoil > 0.3 ? 34 : 16) * dt), snap = vis.hit && vis.hit.age < 0.03;
      for (const key in pose) cur[key] += (pose[key] - cur[key]) * (snap && /^[ngp]|touch|lean|crouch|twist|hipX/.test(key) ? 1 : k);
      if (!boxing) { cur.x = pose.x; cur.y = pose.y; }
    });
    if (!boxing) return athletes.forEach((a, slot) => a.apply(this.vis[slot].cur, { ...ENV[game.id], ball: this.vis[slot].hit?.ball }));

    const [l, r] = this.vis.map((v) => v.cur);
    if (!l.fall && !r.fall) {
      const over = 0.44 - (headX(r) - headX(l)); // 同時出拳:兩個頭不能撞在一起
      if (over > 0) { l.x -= over / 2; r.x += over / 2; }
      for (const [c, f] of [[l, 1], [r, -1]]) { // 前腳不踩到對方腳上
        const tip = -(c.x * f) - 0.19;
        c.ax = Math.min(c.ax, tip); c.bx = Math.min(c.bx, tip);
      }
    }
    const order = game.players[1].act && !game.players[0].act ? [1, 0] : [0, 1]; // 出拳的先算,對方的手再讓開
    const down = game.players[0].down || game.players[1].down;
    if (!down) athletes.forEach((a, slot) => a.apply(this.vis[slot].cur)); // 先把兩人的身體站定,再算拳頭碰到哪裡
    if (down) return athletes.forEach((a, slot) => a.apply(this.vis[slot].cur));
    const [first, second] = order, A = athletes[first], B = athletes[second], a = this.vis[first].cur, b = this.vis[second].cur;
    A.apply(a, { foe: [...B.solids('body'), ...(game.guarding(game.players[second]) ? B.solids('fists') : [])] });
    B.apply(b, { foe: A.solids('body'), yields: A.solids('fists') });
    A.apply(a, { foe: [...B.solids('body'), ...B.solids('fists')] }); // 還有碰到的話,出拳的停在對方手套上
  }
}
const headX = (c) => (c.x < 0 ? 1 : -1) * (c.hipX + Math.sin(c.lean) * 0.64 + 0.03) + c.x;
