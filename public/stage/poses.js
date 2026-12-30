// 把遊戲狀態翻譯成姿勢。手的位置相對於兩肩中心,單位公尺,+x 為面對的方向。
//  x,y,z 位置  yaw 整個人轉向  hipX 重心前後  crouch 蹲  lean 前傾  twist 轉身(+ 為近側肩向前)  nod 仰頭  fall 倒地
//  n* 近側手(持拍手/前手)  f* 遠側手  g* 球拍方向  e* 近側手肘朝向  a* 近側腳踝  b* 遠側腳踝
// 動作依據:拳擊取自側面沙包分析影片;桌球、羽球取自教練教學的站姿、引拍、擊球、收拍要點。
import { MOVES } from '../games/boxing.js';

const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
const lerp = (a, b, t) => a + (b - a) * t;
const out = (t) => 1 - (1 - clamp(t)) ** 3;
const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const SHOULDER = 1.33;

export const BASE = {
  x: 0, y: 0, z: 0, yaw: 0, hipX: 0, crouch: 0.3, lean: 0.25, twist: 0, nod: 0, fall: 0,
  nx: 0.3, ny: -0.26, nz: 0.2, fx: 0.28, fy: -0.2, fz: -0.16, ex: -0.35, ey: -1,
  gx: 0.5, gy: 0.85, gz: 0.15, ax: -0.24, ay: 0, bx: 0.26, by: 0, // 持拍側的腳在後
};

function mix(pose, target, k) {
  for (const key in target) pose[key] = lerp(pose[key], target[key], k);
}

/** 擊球:先貼著擊球點,再順勢收拍。hit = { age, x, y } 為相對選手的擊球點。 */
function strike(pose, hit, contact, follow, tipLength) {
  let gx = hit.x, gy = Math.max(-0.5, hit.y - (SHOULDER - 0.35));
  const n = Math.hypot(gx, gy) || 1;
  gx /= n; gy /= n;
  const touch = { ...contact, gx, gy, gz: 0.05, nx: hit.x - gx * tipLength, ny: hit.y - SHOULDER - gy * tipLength, nz: 0.12 };
  const u = hit.age / 0.34, leave = u < 0.72 ? 1 : 1 - smooth((u - 0.72) / 0.28);
  mix(pose, touch, leave);
  mix(pose, follow, u < 0.1 ? 0 : out((u - 0.1) / 0.45) * leave);
}
function whiff(pose, t, follow) {
  const u = t / 0.34;
  mix(pose, follow, u < 0.7 ? out(u / 0.45) : 1 - smooth((u - 0.7) / 0.3));
}

// ---- 桌球 ----
const TT = {
  // 引拍:從髖部轉,手肘跟著身體走,重心壓後腳
  back: { nx: -0.13, ny: -0.3, nz: 0.36, gx: -0.55, gy: 0.6, twist: -0.95, hipX: -0.12, crouch: 0.6, lean: 0.34, fx: 0.32, fy: -0.12, fz: -0.05 },
  high: { nx: -0.14, ny: 0.24, nz: 0.32, gx: -0.4, gy: 0.9, twist: -1.05, hipX: -0.12, crouch: 0.32, lean: 0.08, fx: 0.34, fy: 0.24, fz: -0.1 },
  hit: { twist: 0.1, hipX: 0.06, lean: 0.4, ay: 0.05 },
  follow: {
    // 收拍:前臂像敬禮,球拍指向來球處,後腳跟離地
    drive: { nx: 0.4, ny: 0.2, nz: -0.02, gx: 0.72, gy: 0.68, twist: 0.6, lean: 0.42, hipX: 0.13, ay: 0.08, crouch: 0.4 },
    lob: { nx: 0.32, ny: 0.4, nz: 0.02, gx: 0.2, gy: 1, twist: 0.45, lean: 0.14, crouch: 0.15, hipX: 0.08, ay: 0.07 },
    pop: { nx: 0.4, ny: 0.05, nz: 0.04, gx: 0.7, gy: 0.6, twist: 0.3, hipX: 0.04 },
    drop: { nx: 0.54, ny: -0.22, nz: 0.08, gx: 0.96, gy: 0.2, twist: 0.3, lean: 0.62, hipX: 0.1, bx: 0.4 },
    smash: { nx: 0.36, ny: -0.36, nz: -0.16, gx: 0.6, gy: -0.8, twist: 0.95, lean: 0.62, hipX: 0.18, ax: -0.4, ay: 0.12, bx: 0.4 },
  },
};

export function pingpong(g, slot, vis, time) {
  const p = g.players[slot], b = Math.sin(time * 5.5 + slot * 2);
  const pose = { ...BASE, x: p.x, crouch: 0.5 + b * 0.035, lean: 0.4, nx: 0.33, ny: -0.29, nz: 0.22, gx: 0.85, gy: 0.5, fx: 0.32, fy: -0.27, ax: -0.27, bx: 0.27, ay: Math.max(0, b) * 0.02, by: Math.max(0, -b) * 0.02 };
  if (g.path && g.state === 'rally' && g.path.shooter !== slot) { // 球過來就自動引拍,玩家看得出何時該揮
    const left = g.path.tc - g.path.t, last = g.path.segs.at(-1);
    const peak = last.z0 + (last.vz * last.vz) / (2 * last.g);
    mix(pose, peak > 1.3 ? TT.high : TT.back, smooth(1 - (left - 0.1) / 0.42));
  }
  if (g.state === 'serve' && g.server === slot) mix(pose, { nx: -0.02, ny: -0.24, nz: 0.32, gx: 0.1, gy: 0.9, twist: -0.7, fx: 0.38, fy: -0.26, fz: 0.02, lean: 0.42, crouch: 0.5 }, 1);
  const follow = TT.follow[p.kind] ?? TT.follow.drive;
  if (vis.hit) strike(pose, vis.hit, TT.hit, follow, 0.17);
  else if (p.swing < 0.34) whiff(pose, p.swing, follow);
  return pose;
}

// ---- 羽球 ----
const BD = {
  // 側身對網、非持拍手前舉瞄球、持拍手肘抬高
  ready: { nx: -0.2, ny: 0.24, nz: 0.26, gx: -0.35, gy: 0.9, ex: -0.8, ey: -0.2, twist: -1.2, lean: -0.1, hipX: -0.1, fx: 0.36, fy: 0.42, fz: -0.06, ax: -0.32, bx: 0.26, crouch: 0.34 },
  scratch: { nx: -0.12, ny: 0.3, nz: 0.2, gx: -0.75, gy: -0.55, ex: -0.2, ey: 0.6, twist: -0.8, lean: -0.16, fx: 0.28, fy: 0.1 }, // 球拍落到背後
  low: { nx: 0.02, ny: -0.3, nz: 0.34, gx: -0.4, gy: -0.45, twist: -0.4, crouch: 0.75, lean: 0.36, ax: 0.42, bx: -0.36, fx: -0.2, fy: -0.02, fz: -0.3 },
  hit: { twist: 0.2, lean: 0.12, hipX: 0.06, fx: 0.12, fy: -0.12, ex: -0.2, ey: -0.6 },
  lunge: { twist: 0.25, lean: 0.5, crouch: 0.95, ax: 0.62, bx: -0.52, by: 0.1, hipX: 0.12, fx: -0.34, fy: 0.02, fz: -0.36 }, // 持拍腳跨步,另一手往後平衡
  follow: {
    clear: { nx: 0.4, ny: 0.12, nz: -0.1, gx: 0.85, gy: 0.2, twist: 0.7, lean: 0.24, hipX: 0.12, ax: 0.2, bx: -0.24 },
    drive: { nx: 0.48, ny: 0.02, nz: -0.14, gx: 0.95, gy: 0.05, twist: 0.75, lean: 0.36, hipX: 0.12, ax: 0.3, bx: -0.3 },
    drop: { nx: 0.5, ny: -0.12, nz: 0.02, gx: 0.92, gy: -0.15, twist: 0.35, lean: 0.4, hipX: 0.08 },
    lift: { nx: 0.42, ny: 0.3, nz: -0.02, gx: 0.45, gy: 0.9, twist: 0.45, lean: 0.3, crouch: 0.7, ax: 0.56, bx: -0.46 },
    // 揮過身體到對側,持拍腳跟上落地
    smash: { nx: 0.26, ny: -0.42, nz: -0.24, gx: 0.25, gy: -0.95, twist: 1.15, lean: 0.68, hipX: 0.2, ax: 0.42, bx: -0.36, by: 0.12, crouch: 0.5, fx: -0.12, fy: -0.2 },
  },
};

export function badminton(g, slot, vis, time) {
  const p = g.players[slot], s = slot ? 1 : -1, b = g.shuttle, air = p.y > 0, beat = Math.sin(time * 6 + slot * 2);
  const pose = { ...BASE, x: p.x, y: p.y, crouch: 0.42 + beat * 0.04, lean: 0.27, nx: 0.36, ny: -0.06, nz: 0.16, gx: 0.55, gy: 0.85, fx: 0.26, fy: -0.12, ax: 0.26, bx: -0.26, by: 0.03 };
  if (Math.abs(p.mx) > 0.12 && !air && !(g.state === 'serve' && g.server === slot)) {
    const c = p.run * 4.4, dir = Math.sign(p.mx) * -s, sw = Math.sin(c);
    mix(pose, {
      ax: sw * 0.42, ay: Math.max(0, Math.cos(c)) * 0.2, bx: -sw * 0.42, by: Math.max(0, -Math.cos(c)) * 0.2,
      lean: 0.18 + dir * 0.26, fx: 0.08 + sw * 0.28, fy: -0.16, twist: sw * 0.22, crouch: 0.3 + Math.abs(Math.cos(c)) * 0.12, hipX: dir * 0.05,
    }, 1);
  }
  const mine = g.state === 'rally' && g.last !== slot && b.x * s > -0.6;
  if (mine && p.swing > 0.2) {
    const k = smooth(1.6 - Math.hypot(b.x - p.x, b.z - p.y - 1.5) / 1.9);
    const { ax, ay, bx, by } = pose;
    mix(pose, b.z > p.y + 1.35 ? BD.ready : BD.low, k);
    if (Math.abs(p.mx) > 0.12) Object.assign(pose, { ax, ay, bx, by }); // 跑動中腳步優先
  }
  if (air) { // 起跳後剪刀腳換步
    const k = clamp(0.5 - p.vy / 7);
    mix(pose, { ax: lerp(-0.34, 0.26, k), ay: lerp(0.26, 0.08, k), bx: lerp(0.12, -0.3, k), by: lerp(0.06, 0.3, k), crouch: 0.02 }, 1);
  }
  if (g.state === 'serve' && g.server === slot) mix(pose, { nx: -0.08, ny: -0.36, nz: 0.32, gx: -0.25, gy: -0.7, twist: -0.6, fx: 0.42, fy: -0.26, fz: 0.04, lean: 0.16, ax: -0.28, bx: 0.24, crouch: 0.25 }, 1);
  const low = vis.hit && vis.hit.y < 1.25;
  const follow = low && p.kind === 'clear' ? BD.follow.lift : BD.follow[p.kind] ?? BD.follow.drive;
  if (vis.hit) strike(pose, vis.hit, low ? BD.lunge : BD.hit, follow, 0.5);
  else if (p.live) mix(pose, BD.scratch, out(p.swing / 0.06));
  else if (p.swing < 0.34) whiff(pose, p.swing, follow);
  return pose;
}

// ---- 拳擊 ----
const TUCK = { ex: -0.02, ey: -1 };
export function boxing(g, slot, vis, time) {
  const p = g.players[slot], f = slot ? -1 : 1, b = Math.sin(time * 7 + slot * 2.2);
  // 側身架式:手套在臉頰旁、手肘夾肋骨、後腳跟離地
  const pose = {
    ...BASE, ...TUCK, x: -f * 0.6, crouch: 0.42 + b * 0.04, lean: 0.2, twist: 0.5, hipX: b * 0.012,
    nx: 0.31, ny: 0.13 + b * 0.012, nz: 0.09, fx: 0.18, fy: 0.13 - b * 0.012, fz: -0.06, ax: 0.32, bx: -0.34, by: 0.05 + Math.max(0, b) * 0.02,
  };
  if (g.guarding(p)) mix(pose, { nx: 0.24, ny: 0.22, nz: 0.075, fx: 0.22, fy: 0.21, fz: -0.075, lean: 0.27, crouch: 0.55, twist: 0.12, nod: -0.22 }, 1);
  if (p.act) {
    const { act } = p, lead = act.hand === 'l', upper = act.kind === 'upper', body = MOVES[act.kind].zone === 'body';
    const u = clamp(act.t / act.up), back = act.t < act.up ? 0 : smooth((act.t - act.up - 0.06) / act.rec);
    const drive = (u ** 2.4) * (1 - back); // 腳與髖先動
    const reach = (u ** 5) * (1 - back); // 拳頭最後才甩出去
    const load = Math.sin(clamp(u * 1.15) * Math.PI) * (1 - back);
    const [hx, hy, hz, ox, oy] = lead ? ['nx', 'ny', 'nz', 'fx', 'fy'] : ['fx', 'fy', 'fz', 'nx', 'ny'];
    const turn = lead ? 1.1 : -0.85;
    mix(pose, upper ? { [hx]: 0.08, [hy]: -0.46, crouch: 1, lean: 0.36, twist: 0.5 - turn * 0.6 }
      : body ? { [hx]: 0.04, [hy]: -0.36, crouch: 0.9, lean: 0.42, twist: 0.5 - turn * 0.45 }
        : { [hx]: 0.12, [hy]: 0.08, twist: 0.5 - turn * 0.3, crouch: 0.5 }, load);
    mix(pose, upper ? { twist: turn * 0.8, hipX: 0.16, crouch: 0.02, lean: 0.04, bx: -0.3, by: 0.1 }
      : body ? { twist: turn * 0.9, hipX: 0.14, crouch: 1.05, lean: 0.56, ax: 0.46, bx: -0.52, by: 0.09 }
        : { twist: turn, hipX: lead ? 0.1 : 0.17, crouch: 0.44, lean: lead ? 0.24 : 0.36, ax: lead ? 0.48 : 0.42, bx: lead ? -0.42 : -0.6, by: lead ? 0.07 : 0.12 }, drive);
    mix(pose, { ...(upper ? { [hx]: 0.5, [hy]: 0.3 } : body ? { [hx]: 0.7, [hy]: -0.08 } : { [hx]: 0.78, [hy]: 0.17 }), [hz]: 0, [ox]: 0.16, [oy]: 0.17 }, reach); // 另一手收回護臉
    pose.x += f * 0.08 * drive;
  }
  if (p.dodge) { // 後仰:重心退到後腿,下巴收住
    const k = Math.sin(clamp(p.dodge / 0.46) * Math.PI);
    mix(pose, { lean: -0.5, crouch: 0.75, hipX: -0.2, bx: -0.46, by: 0, nod: 0.12, twist: 0.7, ny: 0.05, fy: 0.12 }, k);
    pose.x -= f * 0.1 * k;
  }
  if (p.recoil > 0.02) {
    mix(pose, vis.struck === 'body' ? { lean: 0.8, crouch: 0.7, nod: -0.35, nx: 0.2, ny: -0.12, fx: 0.16, fy: -0.16, hipX: -0.18 }
      : { lean: -0.4, nod: 0.75, twist: -0.2, hipX: -0.06, nx: 0.16, ny: -0.06, fx: 0.06, fy: -0.1, bx: -0.5, by: 0.02 }, clamp(p.recoil * 1.15));
    pose.x -= f * 0.16 * p.recoil;
  }
  if (p.down) { // 膝蓋先軟,再往後倒
    const t = 2.6 - g.timer;
    mix(pose, { crouch: 0.8, nod: 0.7, nx: 0.05, ny: -0.35, fx: 0, fy: -0.38, lean: -0.15 }, out(t / 0.3));
    mix(pose, { fall: 1, lean: -0.08, crouch: 0.12, nx: 0.1, ny: 0.38, nz: 0.42, fx: -0.1, fy: 0.3, fz: -0.42, ax: 0.16, ay: 0.05, bx: -0.05, by: 0, nod: 0.3 }, smooth((t - 0.15) / 0.55));
  } else if (g.state === 'end' && g.result?.winner === slot) {
    mix(pose, { nx: 0.05, ny: 0.55, nz: 0.2, fx: 0.05, fy: 0.55, fz: -0.2, lean: -0.05, crouch: 0.08, twist: 0, by: 0 }, out((2.4 - g.timer) / 0.4));
  }
  return pose;
}

export function cheer(pose, time) {
  const h = Math.abs(Math.sin(time * 5.5));
  mix(pose, {
    nx: 0.08, ny: 0.52 + h * 0.06, nz: 0.22, fx: 0.08, fy: 0.52 + h * 0.06, fz: -0.22, ex: 0.1, ey: -0.6, gx: 0.1, gy: 1,
    lean: -0.05, crouch: 0.3 - h * 0.28, twist: 0, hipX: 0, ax: 0.12, bx: -0.12, ay: 0, by: 0, nod: 0.15,
  }, 1);
  pose.y += h * 0.1;
}
