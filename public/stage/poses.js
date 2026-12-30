// 把遊戲狀態翻譯成姿勢。手的位置相對於兩肩中心,單位公尺,+x 為面對的方向。
//  x,y,z 位置  yaw 整個人轉向  hipX 重心前後  crouch 蹲  lean 前傾  twist 轉身(+ 為近側肩向前)  nod 仰頭  fall 倒地
//  az,bz 兩腳左右  p* 拍面朝向  look 轉頭  sn,sf 近/遠側聳肩
//  n* 近側手(持拍手/前手)  f* 遠側手  g* 球拍方向  e* 近側手肘朝向  a* 近側腳踝  b* 遠側腳踝
// 動作依據:逐格看側面慢動作影片(桌球正手拉球與攻球、羽球跳殺、拳擊直拳與上勾拳),再照著姿勢重做。
import { CLIPS, sample } from './clips.js';

export const SWING = 0.42; // 擊球到收拍回位的秒數

const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
const lerp = (a, b, t) => a + (b - a) * t;
const out = (t) => 1 - (1 - clamp(t)) ** 3;
const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };

export const BASE = {
  x: 0, y: 0, z: 0, yaw: 0, hipX: 0, crouch: 0.3, lean: 0.25, twist: 0, nod: 0, fall: 0,
  nx: 0.3, ny: -0.26, nz: 0.2, fx: 0.28, fy: -0.2, fz: -0.16, ex: -0.35, ey: -1,
  gx: 0.5, gy: 0.85, gz: 0.15, ax: -0.24, ay: 0, bx: 0.26, by: 0, // 持拍側的腳在後
  az: 0.13, bz: -0.13, px: 1, py: -0.2, pz: 0, look: 0, sn: 0, sf: 0, touch: 0,
};

function mix(pose, target, k) {
  for (const key in target) pose[key] = lerp(pose[key], target[key], k);
}

/** 依序疊上關鍵姿勢:[開始時間, 所需時間, 姿勢]。 */
function keys(pose, t, list) {
  for (const [from, take, target] of list) if (t > from) mix(pose, target, smooth((t - from) / take));
}

/** 擊球:拍面中心正好在球上,往前送,再順勢收拍、回到準備。hit = { age, x, y } 為相對選手的擊球點。 */
function strike(pose, hit, contact, through, follow) {
  const rest = { ...pose };
  mix(pose, { ...contact, touch: 1, nx: hit.x * 0.8, ny: hit.y - 1.3, nz: ((hit.z ?? 0) - pose.z) * 0.6 }, 1);
  keys(pose, hit.age, [[0.02, 0.09, { ...through, touch: 0 }], [0.08, 0.17, follow], [0.27, SWING - 0.27, rest]]);
}
function whiff(pose, t, follow) {
  const rest = { ...pose };
  keys(pose, t, [[0, 0.17, follow], [0.24, SWING - 0.24, rest]]);
}

// ---- 桌球 ----
const TT = {
  // 引拍:轉腰、重心壓到後腳,手臂放鬆垂到膝蓋旁,另一手彎在胸前平衡
  back: { nx: -0.27, ny: -0.47, nz: 0.36, gx: -0.5, gy: -0.62, gz: 0.25, twist: -1.05, hipX: -0.15, crouch: 0.95, lean: 0.46, fx: 0.33, fy: -0.06, fz: 0.02, ex: -0.8, ey: -0.5, bx: 0.36, px: 1, py: -0.35, pz: 0 },
  // 高球:手肘往後拉到肩膀高度
  high: { nx: -0.24, ny: 0.1, nz: 0.36, gx: -0.35, gy: 0.9, gz: 0.2, twist: -1.1, hipX: -0.13, crouch: 0.45, lean: 0.12, fx: 0.36, fy: 0.24, fz: 0, ex: -1, ey: -0.3, px: 1, py: -0.1, pz: 0 },
  // 觸球:身體已轉正,前臂往前甩,拍面微微下壓
  hit: { gx: 0.45, gy: 0.3, gz: 0.8, twist: 0.05, hipX: 0.05, crouch: 0.62, lean: 0.44, ay: 0.04, fx: 0.2, fy: -0.12, fz: -0.24, px: 1, py: -0.3, pz: -0.4, ex: -0.5, ey: -0.9 },
  hitHigh: { gx: 0.35, gy: 0.8, gz: 0.45, twist: 0.05, hipX: 0.05, crouch: 0.2, lean: 0.24, ay: 0.06, fx: 0.18, fy: 0, fz: -0.24, px: 1, py: -0.45, pz: -0.3, ex: -0.4, ey: -0.6 },
  hitShort: { gx: 0.7, gy: 0.25, gz: 0.6, twist: 0.25, hipX: 0.16, crouch: 0.72, lean: 0.8, ay: 0.05, fx: 0.06, fy: -0.1, fz: -0.26, px: 0.6, py: 0.7, pz: 0, bx: 0.34 },
  // 送出去:手往前,還沒收
  through: {
    drive: { nx: 0.5, ny: 0.0, nz: 0.16, gx: 0.75, gy: 0.55, gz: 0.1, twist: 0.4, hipX: 0.12, lean: 0.5, ay: 0.07 },
    lob: { nx: 0.42, ny: 0.22, nz: 0.18, gx: 0.45, gy: 0.85, gz: 0.1, twist: 0.3, lean: 0.24, crouch: 0.3 },
    drop: { nx: 0.56, ny: -0.2, nz: 0.18, gx: 0.95, gy: 0.2, gz: 0.1, twist: 0.35, lean: 0.8 },
    smash: { nx: 0.52, ny: 0.0, nz: 0.1, gx: 0.85, gy: 0.0, gz: 0, twist: 0.6, lean: 0.55, hipX: 0.18, ay: 0.1 },
  },
  // 收拍:前臂收到額頭前,重心過到前腳
  follow: {
    drive: { nx: 0.38, ny: 0.2, nz: -0.02, gx: 0.45, gy: 0.85, gz: -0.25, twist: 0.65, lean: 0.46, hipX: 0.15, ay: 0.09, crouch: 0.55, fx: 0.04, fy: -0.16, fz: -0.28 },
    lob: { nx: 0.32, ny: 0.4, nz: 0.04, gx: 0.15, gy: 1, gz: -0.1, twist: 0.45, lean: 0.14, crouch: 0.15, hipX: 0.08, ay: 0.07 },
    drop: { nx: 0.52, ny: -0.14, nz: 0.12, gx: 0.95, gy: 0.3, gz: 0, twist: 0.3, lean: 0.7, hipX: 0.12 },
    smash: { nx: 0.34, ny: -0.22, nz: -0.14, gx: 0.6, gy: -0.6, gz: -0.4, twist: 1, lean: 0.62, hipX: 0.2, ay: 0.13, crouch: 0.6, fx: -0.06, fy: -0.12, fz: -0.3 },
  },
};

export function pingpong(g, slot, vis, time) {
  const p = g.players[slot], b = Math.sin(time * 5.5 + slot * 2);
  // 準備:兩腳比肩寬、膝蓋彎、上身前傾,雙手都在肚子前面;身體站在球的左邊,揮拍才有空間
  const pose = {
    ...BASE, x: p.x, z: p.w - 0.4, crouch: 0.72 + b * 0.035, lean: 0.52, hipX: -0.05, twist: -0.12, nx: 0.36, ny: -0.24, nz: 0.13, gx: 0.8, gy: 0.5, gz: -0.05, px: 0.2, py: 0, pz: 1,
    fx: 0.3, fy: -0.25, fz: -0.15, ax: -0.3, az: 0.22, bx: 0.28, bz: -0.2, ay: Math.max(0, b) * 0.015, by: Math.max(0, -b) * 0.015,
  };
  const sp = clamp(Math.max(Math.abs(vis.v ?? 0), Math.abs(vis.slide ?? 0)) / 1.2 - 0.1), step = Math.sin((vis.walk ?? 0) * 9); // 小碎步
  pose.ay += Math.max(0, step) * 0.08 * sp;
  pose.by += Math.max(0, -step) * 0.08 * sp;
  pose.ax += step * 0.05 * sp;
  pose.bx -= step * 0.05 * sp;
  pose.az += Math.cos((vis.walk ?? 0) * 9) * 0.07 * sp;
  pose.bz += Math.cos((vis.walk ?? 0) * 9) * 0.07 * sp;
  if (g.path && g.state === 'rally' && g.path.shooter !== slot) { // 球過來就自動引拍,快到時開始往前揮,玩家看得出何時該揮
    const left = g.path.tc - g.path.t, last = g.path.segs.at(-1);
    const peak = last.z0 + (last.vz * last.vz) / (2 * last.g), high = peak > 1.3, short = Math.abs(g.path.contact) < 1.3;
    mix(pose, high ? TT.high : short ? { ...TT.back, nx: 0.02, ny: -0.3, twist: -0.5, gy: 0.2, gx: 0.3 } : TT.back, smooth(1 - (left - 0.16) / 0.4));
    if (left < 0.1) mix(pose, { twist: -0.45, hipX: -0.03, nx: high ? -0.08 : 0, ny: high ? 0.14 : -0.36 }, smooth((0.1 - left) / 0.14));
  }
  if (g.state === 'serve' && g.server === slot) { // 球托在另一隻手的掌心上
    const ball = g.ball();
    mix(pose, { z: ball.w - 0.12, nx: -0.08, ny: -0.22, nz: 0.36, gx: -0.1, gy: 0.75, gz: 0.4, px: 1, py: -0.2, pz: 0, twist: -0.75, fx: Math.abs(p.x - ball.x) - 0.17, fy: -0.24, fz: 0.12, lean: 0.5, crouch: 0.6 }, 1);
  }
  const kind = p.kind === 'pop' ? 'drive' : p.kind, follow = TT.follow[kind] ?? TT.follow.drive;
  if (vis.hit) strike(pose, vis.hit, vis.hit.y > 1.25 ? TT.hitHigh : vis.hit.x > 0.6 ? TT.hitShort : TT.hit, TT.through[kind] ?? TT.through.drive, follow);
  else if (p.swing < SWING) whiff(pose, p.swing, follow);
  return pose;
}

// ---- 羽球 ----
const BD = {
  // 側身對網、非持拍手前舉瞄球、持拍手肘抬高
  ready: { nx: -0.2, ny: 0.24, nz: 0.26, gx: -0.35, gy: 0.9, ex: -0.8, ey: -0.2, twist: -1.2, lean: -0.1, hipX: -0.1, fx: 0.36, fy: 0.42, fz: -0.06, ax: -0.32, bx: 0.26, crouch: 0.34 },
  scratch: { nx: -0.12, ny: 0.3, nz: 0.2, gx: -0.75, gy: -0.55, ex: -0.2, ey: 0.6, twist: -0.8, lean: -0.16, fx: 0.28, fy: 0.1 }, // 球拍落到背後
  low: { nx: 0.02, ny: -0.3, nz: 0.38, gx: -0.4, gy: -0.45, gz: 0.3, twist: -0.4, crouch: 0.75, lean: 0.36, ax: 0.42, bx: -0.36, fx: -0.2, fy: -0.02, fz: -0.3 },
  hit: { gx: 0.12, gy: 0.98, gz: 0.06, crouch: 0.02, sn: 0.05, twist: 0.2, lean: 0.12, hipX: 0.06, fx: 0.12, fy: -0.12, ex: -0.2, ey: -0.6 },
  lunge: { gx: 0.8, gy: -0.15, gz: 0.3, twist: 0.25, lean: 0.5, crouch: 0.95, ax: 0.62, bx: -0.52, by: 0.1, hipX: 0.12, fx: -0.34, fy: 0.02, fz: -0.36 }, // 持拍腳跨步,另一手往後平衡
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
  const pose = { ...BASE, x: p.x, y: p.y, z: -0.22, crouch: 0.5 + beat * 0.04, lean: 0.32, nx: 0.36, ny: -0.06, nz: 0.16, gx: 0.55, gy: 0.85, fx: 0.26, fy: -0.12, ax: 0.24, az: 0.19, bx: -0.26, bz: -0.19, by: 0.03 };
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
  if (air) { // 上升時兩小腿往後收、上身後仰,揮拍後前後腳交換落地
    const k = clamp(0.5 - p.vy / 7);
    mix(pose, { ax: lerp(-0.42, 0.28, k), ay: lerp(0.3, 0.08, k), bx: lerp(-0.12, -0.34, k), by: lerp(0.14, 0.3, k), crouch: 0.02, hipX: lerp(0.06, 0, k) }, 1);
  }
  if (g.state === 'serve' && g.server === slot) mix(pose, { nx: -0.08, ny: -0.36, nz: 0.32, gx: -0.25, gy: -0.7, twist: -0.6, fx: 0.42, fy: -0.26, fz: 0.04, lean: 0.16, ax: -0.28, bx: 0.24, crouch: 0.25 }, 1);
  const low = vis.hit && vis.hit.y < 1.25, mid = vis.hit && !low && vis.hit.y < 1.75;
  const follow = low && p.kind === 'clear' ? BD.follow.lift : BD.follow[p.kind] ?? BD.follow.drive;
  if (vis.hit) {
    const { ay, by } = pose, contact = low ? BD.lunge : mid ? { ...BD.hit, gx: 0.6, gy: 0.75, crouch: 0.35, lean: 0.24, sn: 0 } : BD.hit;
    strike(pose, vis.hit, contact, follow === BD.follow.smash ? BD.follow.drive : follow, follow);
    if (air) Object.assign(pose, { ay: Math.max(ay, 0.05), by: Math.max(by, 0.05) });
  }
  else if (p.live) mix(pose, BD.scratch, out(p.swing / 0.06));
  else if (p.swing < SWING) whiff(pose, p.swing, follow);
  return pose;
}

// ---- 拳擊 ----
export const STANCE = 0.66; // 兩人各自離擂台中央的距離
const PUNCH = {
  // load 蓄力 → drive 腳與髖帶動 → fist 拳頭最後甩出(都相對於兩肩中心)
  jab: { load: { hx: 0.24, hy: 0.06, twist: 0.42, hipX: -0.03 }, drive: { twist: 1.12, hipX: 0.12, crouch: 0.46, lean: 0.24, ax: 0.44, bx: -0.38, by: 0.08 }, fist: { hx: 0.86, hy: 0.2, hz: 0.04 } },
  cross: { load: { hx: 0.1, hy: 0.06, twist: 0.75, hipX: -0.08, crouch: 0.55 }, drive: { twist: -0.85, hipX: 0.2, crouch: 0.5, lean: 0.38, ax: 0.42, bx: -0.52, by: 0.13 }, fist: { hx: 0.9, hy: 0.17, hz: 0.02 } },
  body: { load: { hx: 0.08, hy: -0.12, twist: 0.7, crouch: 0.95, lean: 0.4, hipX: -0.04 }, drive: { twist: -0.75, hipX: 0.18, crouch: 1.2, lean: 0.6, ax: 0.46, bx: -0.52, by: 0.12 }, fist: { hx: 0.86, hy: -0.04, hz: 0.02 } },
  // 上勾拳:手先打開往下沉、膝蓋蹲深,再由腳往上頂,手肘保持彎曲
  upper: { load: { hx: 0.2, hy: -0.42, twist: 0.85, crouch: 1.05, lean: 0.42, hipX: -0.02 }, drive: { twist: -0.7, hipX: 0.2, crouch: 0.05, lean: 0.1, ax: 0.4, bx: -0.36, by: 0.13 }, fist: { hx: 0.6, hy: 0.16, hz: 0.02 } },
};
export function boxing(g, slot, vis, time) {
  const p = g.players[slot], f = slot ? -1 : 1, q = time * 6.2 + slot * 2.2, b = Math.sin(q);
  // 側身架式:下巴收在前肩後面、後手貼臉頰、前手略低略前、手肘夾肋骨、後腳跟離地;重心小幅前後移動
  const pose = {
    ...BASE, ex: -0.05, ey: -1, x: -f * STANCE, crouch: 0.5 + b * 0.05, lean: 0.24, twist: 0.55, hipX: Math.sin(q * 0.5) * 0.025, nod: -0.1,
    nx: 0.33, ny: 0.08 + b * 0.014, nz: 0.13, fx: 0.2, fy: 0.13 - b * 0.01, fz: -0.11, ax: 0.32, az: 0.14, bx: -0.34, bz: -0.17, by: 0.05 + Math.max(0, b) * 0.02,
  };
  if (g.guarding(p)) mix(pose, { nx: 0.25, ny: 0.22, nz: 0.115, fx: 0.24, fy: 0.21, fz: -0.115, lean: 0.32, crouch: 0.66, twist: 0.1, nod: -0.22, sn: 0.03, sf: 0.03 }, 1);
  if (p.act) {
    const { act } = p, lead = act.hand === 'l', m = PUNCH[act.kind];
    const u = clamp(act.t / act.up), back = act.t < act.up ? 0 : smooth((act.t - act.up - 0.06) / act.rec);
    const load = smooth(u / 0.38) * (1 - smooth((u - 0.38) / 0.4)), clip = CLIPS[act.kind];
    let drive = smooth((u - 0.22) / 0.68) * (1 - back), reach = smooth((u - 0.45) / 0.55) * (1 - back);
    if (clip) { // 直拳、重拳用真人動作的節奏:身體先轉、拳頭追上,打到後停一下才慢慢收
      const k = (act.t - act.up) / (act.rec + 0.1);
      [drive, reach] = [clip.turn, clip.reach].map((c) => (k < 0 ? sample(c.out, u) : sample(c.back, k)));
    }
    const [x, y, z, ox, oy, sh] = lead ? ['nx', 'ny', 'nz', 'fx', 'fy', 'sn'] : ['fx', 'fy', 'fz', 'nx', 'ny', 'sf'];
    // 前手的身體、上勾拳:轉的方向相反
    const turn = (o) => { const { hx, hy, hz, twist, ...rest } = o; return { ...rest, ...(twist === undefined ? {} : { twist: lead && act.kind !== 'jab' ? 1.1 - twist : twist }), ...(hx === undefined ? {} : { [x]: hx, [y]: hy }), ...(hz === undefined ? {} : { [z]: hz }) }; };
    mix(pose, turn(m.load), load);
    mix(pose, turn(m.drive), drive);
    mix(pose, { ...turn(m.fist), [ox]: 0.18, [oy]: 0.17, [sh]: act.kind === 'jab' || act.kind === 'cross' ? 0.06 : 0.02, nod: -0.16 }, reach); // 另一手收回護臉、肩膀頂住下巴
    pose.x += f * 0.07 * drive;
  }
  if (p.dodge) { // 後仰:重心退到後腿,下巴收住
    const k = Math.sin(clamp(p.dodge / 0.46) * Math.PI);
    mix(pose, { lean: -0.46, crouch: 0.9, hipX: -0.2, bx: -0.48, by: 0, nod: 0.12, twist: 0.7, ny: 0.05, fy: 0.12 }, k);
    pose.x -= f * 0.12 * k;
  }
  if (p.recoil > 0.02) { // 頭先被打偏,身體才跟著退
    mix(pose, vis.struck === 'body' ? { lean: 0.8, crouch: 0.8, nod: -0.35, nx: 0.24, ny: -0.1, fx: 0.2, fy: -0.14, hipX: -0.18 }
      : { lean: -0.3, nod: 0.55, look: vis.side * 0.75, twist: 0.1, hipX: -0.08, nx: 0.24, ny: -0.08, nz: 0.2, fx: 0.16, fy: -0.06, fz: -0.2, bx: -0.5, by: 0.02 }, clamp(p.recoil * 1.15));
    if (vis.struck !== 'body') pose.nod = lerp(-0.1, 0.6, sample(CLIPS.snap, 1 - p.recoil)); // 頭猛地後仰再彈回來
    pose.x -= f * 0.14 * p.recoil;
  }
  if (p.down) { // 膝蓋先軟,再往後倒
    const t = 2.6 - g.timer;
    const { time: long, ...track } = CLIPS.fall, u = t / long, lying = {};
    for (const key in track) lying[key] = sample(track[key], u);
    mix(pose, { ...lying, crouch: Math.min(3.05, lying.crouch), by: 0, sn: 0, sf: 0, look: 0, nod: lerp(0.5, 1, smooth((t - 0.6) / 0.4)) }, smooth(t / 0.18));
  } else if (g.state === 'end' && g.result?.winner === slot) {
    mix(pose, { nx: 0.05, ny: 0.55, nz: 0.2, fx: 0.05, fy: 0.55, fz: -0.2, lean: -0.05, crouch: 0.08, twist: 0, by: 0 }, out((1.5 - g.timer) / 0.4)); // 等對手倒下才舉手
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
