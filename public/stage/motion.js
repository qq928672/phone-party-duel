// 動作:把每一格的姿勢平滑接起來,套到選手身上,並處理兩人之間的碰撞。
import * as poses from './poses.js';
import { TABLE } from '../games/pingpong.js';
import { COURT } from '../games/badminton.js';

// 身體各部位跟上目標姿勢的方式:[頻率, 阻尼]。軀幹先動、手臂後到、空著的手最鬆,停下來時會多晃一點點才收住
const LOOSE = { legs: [17, 0.95], torso: [14, 0.78], arm: [15, 0.74], off: [10.5, 0.6], head: [12, 0.65], rest: [18, 1] };
const PART = {};
for (const [part, list] of Object.entries({
  legs: 'ax ay az bx by bz', torso: 'hipX crouch lean twist sn sf', arm: 'nx ny nz gx gy gz px py pz ex ey', off: 'fx fy fz', head: 'nod look',
})) for (const key of list.split(' ')) PART[key] = part;

/** 彈簧跟隨:有速度、有慣性,動作才有起步、甩過頭和收回,不會像機器一樣直接停住。 */
function spring(cur, vel, key, goal, [freq, damp], boost, dt) {
  const w = freq * boost;
  let v = vel[key] ?? 0, x = cur[key];
  for (let left = dt; left > 1e-6; left -= 1 / 120) {
    const h = Math.min(left, 1 / 120);
    v = (v + w * w * (goal - x) * h) / (1 + 2 * damp * w * h + w * w * h * h);
    x += v * h;
  }
  vel[key] = v;
  cur[key] = x;
}

const ENV = { pingpong: { table: TABLE }, badminton: { net: COURT.net }, boxing: {} };

export class Motion {
  constructor() { this.reset(); }

  reset() { this.vis = [0, 1].map(() => ({ hit: null, struck: 'head', side: 1, cur: null, vel: {}, slide: 0, wasAir: false, step: 0, walk: 0, v: 0 })); }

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
        const dw = (p.w ?? 0) - (vis.pw ?? p.w ?? 0); // 桌球左右移動也要踏步,不能滑過去
        vis.walk += Math.hypot(p.x - (vis.px ?? p.x), dw);
        vis.slide += ((dw / dt || 0) - vis.slide) * Math.min(1, dt * 12);
        vis.px = p.x;
        vis.pw = p.w;
      }
      const pose = poses[game.id](game, slot, vis, time);
      if (party === slot) poses.cheer(pose, time);
      vis.cur ??= { ...pose };
      const { cur } = vis;
      const busy = vis.hit || p.act || p.live || p.recoil > 0.3, snap = vis.hit && vis.hit.age < 0.03;
      for (const key in pose) {
        const part = PART[key] ?? 'rest';
        if (snap && /^[ngp]|touch|lean|crouch|twist|hipX/.test(key)) { vis.vel[key] = 0; cur[key] = pose[key]; } // 擊球那一格要準
        else if (part === 'rest') cur[key] += (pose[key] - cur[key]) * (1 - Math.exp(-(busy ? 42 : 16) * dt));
        else spring(cur, vis.vel, key, pose[key], LOOSE[part], busy ? (part === 'off' || part === 'head' ? 1.9 : 2.9) : 1, dt);
      }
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
