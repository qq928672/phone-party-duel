// 產生選手的身體模型 public/assets/models/body.bin。改了形狀才需要重跑:node tools/body.mjs
// 做法:用平滑相接的膠囊描述身體表面(距離場),轉成網格,再依離哪根骨頭近算出綁骨權重,所以關節彎曲時皮膚和衣服是連在一起的。
// 座標:+x 面對的方向, +y 上, +z 靠鏡頭側(near)。
import { REST, BONES } from '../public/stage/rig.js';
import { pack } from './pack.mjs';

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.sqrt(dot(a, a));
const unit = (a) => { const n = len(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const mixv = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
const smooth = (a, b, n) => { const t = clamp((n - a) / (b - a)); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/** 兩端半徑不同的膠囊;flat 把前後壓扁。 */
const cap = (a, b, ra, rb = ra, flat = 1) => {
  const d = sub(b, a), n = dot(d, d) || 1e-9;
  return (p) => { const q = sub(p, a), t = clamp(dot(q, d) / n), e = sub(q, [d[0] * t, d[1] * t, d[2] * t]); e[0] /= flat; return len(e) - (ra + (rb - ra) * t); };
};
const ell = (c, r) => (p) => { const q = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]], n = len(q); return (n - 1) * Math.min(...r); };
const blend = (list, k) => (p) => { let d = 9; for (const f of list) d = smin(d, f(p), k); return d; };
const both = (f) => [f(1), f(-1)];
const H = REST.hip[1];
const T = (x, y, z) => [x, H + y, z];
const J = (side) => (side > 0 ? { ...REST.near } : { ...REST.far });

// ---- 身體 ----
const torso = blend([
  cap(T(-0.005, -0.03, -0.06), T(-0.005, -0.03, 0.06), 0.112, 0.112, 0.92), // 骨盆
  cap(T(0, 0.13, -0.052), T(0, 0.13, 0.052), 0.098, 0.098, 0.9), // 腰
  cap(T(0.004, 0.29, -0.078), T(0.004, 0.29, 0.078), 0.112, 0.112, 0.93), // 胸廓
  cap(T(-0.012, 0.415, -0.12), T(-0.012, 0.415, 0.12), 0.062), // 肩胛與鎖骨
  ...both((s) => ell(T(0.07, 0.335, s * 0.062), [0.05, 0.05, 0.068])), // 胸肌
  ...both((s) => cap(T(-0.06, 0.36, s * 0.085), T(-0.045, 0.2, s * 0.06), 0.05, 0.035)), // 背闊肌
  ...both((s) => cap(T(-0.005, 0.53, s * 0.03), T(-0.01, 0.44, s * 0.13), 0.034, 0.04)), // 斜方肌
  ...both((s) => ell(T(-0.055, -0.085, s * 0.06), [0.08, 0.085, 0.075])), // 臀
], 0.05);
const neck = cap(T(0, 0.45, 0), T(0.028, 0.66, 0), 0.06, 0.057);
const armOf = (s) => {
  const { a, b, c } = J(s).arm, up = unit(sub(b, a)), fo = unit(sub(c, b));
  return blend([
    ell(add(a, up, 0.015), [0.062, 0.066, 0.062]), // 三角肌
    cap(a, b, 0.05, 0.038), ell(add(add(a, up, 0.15), [0.014, 0, 0]), [0.047, 0.075, 0.045]), ell(add(add(a, up, 0.17), [-0.018, 0, 0]), [0.04, 0.08, 0.042]),
    cap(b, add(b, fo, 0.25), 0.039, 0.028), ell(add(b, fo, 0.075), [0.046, 0.07, 0.044]), cap(add(b, fo, 0.2), c, 0.028, 0.028),
  ], 0.03);
};
const legOf = (s) => {
  const { a, b, c } = J(s).leg, up = unit(sub(b, a)), lo = unit(sub(c, b));
  return blend([
    cap(a, b, 0.086, 0.054), ell(add(add(a, up, 0.17), [0.022, 0, 0]), [0.066, 0.15, 0.066]), ell(add(add(a, up, 0.2), [-0.026, 0, 0]), [0.055, 0.14, 0.055]),
    ell(add(b, [0.012, 0, 0]), [0.053, 0.056, 0.05]), // 膝蓋
    cap(b, c, 0.05, 0.035), ell(add(add(b, lo, 0.13), [-0.024, 0, 0]), [0.05, 0.1, 0.052]), // 小腿肚
  ], 0.03);
};
const arms = both(armOf), legs = both(legOf);
const trunk = blend([torso, neck], 0.04);
const body = (p) => smin(smin(trunk(p), p[2] > 0 ? arms[0](p) : arms[1](p), 0.045), p[2] > 0 ? smin(legs[0](p), legs[1](p), 0.012) : smin(legs[1](p), legs[0](p), 0.012), 0.04);

// ---- 衣服:同一個身體往外撐開,再用平面切出下襬和袖口 ----
const wave = (p, k) => Math.sin(p[1] * 46 + Math.sin(p[2] * 21) * 2 + p[0] * 17) * k;
const sleeve = (s) => { const { a, b } = J(s).arm, up = unit(sub(b, a)); return cap(add(a, up, -0.02), add(a, up, 0.19), 0.073, 0.083); };
const sleeves = both(sleeve);
const shirt = (p) => {
  const y = p[1] - H, s = p[2] > 0 ? 0 : 1, { a, b } = J(s ? -1 : 1).arm, up = unit(sub(b, a));
  const loose = 0.013 + 0.016 * smooth(0.2, 0.0, y);
  const hem = both((k) => cap(add(J(k).leg.a, [0, 0.02, 0]), J(k).leg.b, 0.119, 0.119))[s]; // 下襬蓋在短褲外面
  const main = smin(torso(p) - loose, hem(p), 0.05) + wave(p, 0.0035) * smooth(0.36, 0.12, y);
  const cuffed = Math.max(sleeves[s](p) + wave(p, 0.002), dot(sub(p, a), up) - 0.155); // 袖口只切袖子,不切到身體
  return Math.max(smin(main, cuffed, 0.045), -y - 0.085, 0.07 - Math.hypot(p[0] - 0.02, (y - 0.525) * 0.9, p[2] * 0.92));
};
const pants = (long, wide, top) => {
  const tube = both((s) => { const { a, b } = J(s).leg; return cap(add(a, [0, 0.02, 0]), mixv(a, b, 0.8), 0.1, 0.098 + wide); });
  return (p) => {
    const y = p[1] - H, leg = smin(tube[p[2] > 0 ? 0 : 1](p), tube[p[2] > 0 ? 1 : 0](p) + 0.004, 0.012);
    return Math.max(smin(torso(p) - 0.016, leg + wave([p[2], p[1] * 0.5, p[0]], 0.004) * smooth(-0.02, -0.2, y), 0.05), y - top, long - y);
  };
};
const shorts = pants(-0.29, 0.006, 0), trunks = pants(-0.36, 0.022, 0.055);
const belt = (p) => { const y = p[1] - H; return Math.max(torso(p) - 0.021, y - 0.075, 0.018 - y); };
const sock = (top) => (p) => { const leg = legs[p[2] > 0 ? 0 : 1]; return Math.max(leg(p) - 0.006, p[1] - top, 0.05 - p[1]); };

// ---- 綁骨權重 ----
function weights(p) {
  const near = p[2] > 0, w = new Array(BONES.length).fill(0), y = p[1] - H, j = J(near ? 1 : -1), o = near ? 0 : 1;
  const dT = trunk(p), dA = arms[o](p), dL = legs[o](p), cut = (x) => smooth(-0.035, 0.035, x);
  let arm = y > 0.05 ? cut(dT - dA) : 0;
  const along = dot(sub(p, j.arm.a), unit(sub(j.arm.b, j.arm.a)));
  if (along > 0.12 && Math.abs(p[2]) > 0.25) arm = 1;
  const leg = y > 0.05 ? 0 : Math.max(smooth(0.01, -0.13, y) * cut(dT - dL + 0.02), smooth(-0.12, -0.2, y));
  const left = 1 - Math.max(arm, leg);
  const head = smooth(0.52, 0.62, y), chest = smooth(-0.02, 0.3, y);
  w[BONES.indexOf('head')] = left * head;
  w[BONES.indexOf('chest')] = left * (1 - head) * chest;
  w[BONES.indexOf('hips')] = left * (1 - head) * (1 - chest);
  const joint = (whole, { a, b, c }, names) => { // 關節處交給中間的輔助骨,彎到底也不會扁掉
    const axis = unit(add(unit(sub(b, a)), unit(sub(c, b)))), t = dot(sub(p, b), axis), low = smooth(-0.055, 0.055, t), mid = 4 * low * (1 - low) * 0.75;
    [(1 - low) * (1 - mid), mid, low * (1 - mid)].forEach((k, i) => { w[BONES.indexOf(names[i] + (near ? 'N' : 'F'))] += whole * k; });
  };
  joint(arm, j.arm, ['upper', 'elbow', 'fore']);
  joint(leg, j.leg, ['thigh', 'knee', 'shin']);
  const top = w.map((k, i) => [k, i]).sort((x, y) => y[0] - x[0]).slice(0, 4), sum = top.reduce((n, [k]) => n + k, 0);
  return top.map(([k, i]) => [k / sum, i]);
}
const rigid = () => [[1, 0], [0, 0], [0, 0], [0, 0]];

// ---- 距離場 → 網格(surface nets) ----
function grad(f, p, e = 0.0012) { return unit([0, 1, 2].map((i) => { const a = [...p], b = [...p]; a[i] += e; b[i] -= e; return f(a) - f(b); })); }
function build(name, f, lo, hi, step, bind = rigid, keep = null) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / step) + 1), at = (i, j, k) => i + n[0] * (j + n[1] * k), v = new Float32Array(n[0] * n[1] * n[2]);
  const pos = (i, j, k) => [lo[0] + i * step, lo[1] + j * step, lo[2] + k * step];
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) v[at(i, j, k)] = f(pos(i, j, k));
  const id = new Map(), P = [], tri = [];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [];
  for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (!(a & bit)) E.push([a, a | bit]);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const c = C.map(([a, b, d]) => v[at(i + a, j + b, k + d)]);
    if (c.every((x) => x > 0) || c.every((x) => x <= 0)) continue;
    let q = [0, 0, 0], m = 0;
    for (const [a, b] of E) if (c[a] > 0 !== c[b] > 0) { const t = c[a] / (c[a] - c[b]); q = add(q, mixv(C[a], C[b], t)); m++; }
    let p = add([lo[0] + i * step, lo[1] + j * step, lo[2] + k * step], q, step / m);
    for (let r = 0; r < 2; r++) p = add(p, grad(f, p), -clamp(f(p), -step * 0.5, step * 0.5) * 0.9); // 貼回真正的表面
    id.set(at(i, j, k), P.length);
    P.push(p);
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const s = v[at(i, j, k)] > 0;
    for (let ax = 0; ax < 3; ax++) {
      const d = [0, 0, 0]; d[ax] = 1;
      if (s === v[at(i + d[0], j + d[1], k + d[2])] > 0) continue;
      const u = [0, 0, 0], w = [0, 0, 0]; u[(ax + 1) % 3] = 1; w[(ax + 2) % 3] = 1;
      const g = (a, b) => id.get(at(i - a * u[0] - b * w[0], j - a * u[1] - b * w[1], k - a * u[2] - b * w[2]));
      const Q = [g(0, 0), g(1, 0), g(1, 1), g(0, 1)];
      if (Q.some((x) => x === undefined)) continue;
      tri.push(...(s ? [Q[0], Q[2], Q[1], Q[0], Q[3], Q[2]] : [Q[0], Q[1], Q[2], Q[0], Q[2], Q[3]]));
    }
  }
  let used = tri;
  if (keep) { used = []; const ok = P.map(keep); for (let i = 0; i < tri.length; i += 3) if (ok[tri[i]] || ok[tri[i + 1]] || ok[tri[i + 2]]) used.push(tri[i], tri[i + 1], tri[i + 2]); }
  const map = new Map(), out = { name, pos: [], nor: [], skin: [], idx: [] };
  for (const i of used) {
    if (!map.has(i)) { map.set(i, map.size); out.pos.push(P[i]); out.nor.push(grad(f, P[i])); out.skin.push(bind(P[i])); }
    out.idx.push(map.get(i));
  }
  console.log(name, out.pos.length, '頂點', out.idx.length / 3, '面');
  return out;
}

// ---- 頭:圓潤的頭型、小鼻子、耳朵;五官是貼圖(body.js 的 drawFace)。原點在頭的中心 ----
const face = blend([
  ell([-0.014, 0.034, 0], [0.126, 0.12, 0.113]), ell([0.022, -0.038, 0], [0.091, 0.08, 0.079]), // 頭骨、臉
  ell([0.056, -0.092, 0], [0.04, 0.031, 0.034]), // 下巴
  ...both((s) => ell([0.05, -0.03, s * 0.044], [0.045, 0.04, 0.038])), // 臉頰
], 0.045);
const nose = blend([cap([0.112, 0.004, 0], [0.128, -0.026, 0], 0.006, 0.0115), ...both((s) => ell([0.12, -0.03, s * 0.009], [0.01, 0.008, 0.008]))], 0.012);
const ear = (s) => (p) => smin(ell([-0.012, -0.01, s * 0.118], [0.023, 0.034, 0.015])(p), 9, 0.01) + 0.004 * smooth(0.012, 0, Math.hypot(p[0] + 0.01, p[1] + 0.008) - 0.008) * (p[2] * s > 0.112 ? 1 : 0);
const ears = both(ear);
const head = (p) => smin(smin(face(p), nose(p), 0.02), Math.min(ears[0](p), ears[1](p)), 0.014);
/** 髮際線:額頭高、耳前有鬢角、後面到頸後。 */
const hairline = (p) => {
  const x = p[0], burn = smooth(0.016, 0, Math.abs(x - 0.022) - 0.006) * 0.03;
  return 0.092 * smooth(0.0, 0.075, x) + (1 - smooth(-0.055, 0.01, x)) * -0.075 + 0.012 - burn * (1 - smooth(0.05, 0.08, x));
};
const scalp = (thick) => (p) => Math.max(ell([-0.014, 0.034, 0], [0.126 + thick, 0.12 + thick, 0.113 + thick])(p), (hairline(p) - p[1]) * 0.8);
const lock = (a, b, c, r) => { const m = cap(a, b, r, r * 0.82), n = cap(b, c, r * 0.82, r * 0.12); return (p) => smin(m(p), n(p), 0.012); };
const hairs = {
  // 蓬鬆的旁分:一束一束往同一側梳
  hairA: (() => {
    const base = scalp(0.014), locks = blend([
      lock([0.02, 0.15, 0.066], [0.09, 0.142, 0.04], [0.128, 0.108, 0.078], 0.03), lock([0.02, 0.162, 0.035], [0.092, 0.156, 0.0], [0.142, 0.122, 0.036], 0.033),
      lock([0.02, 0.166, 0.0], [0.09, 0.162, -0.036], [0.14, 0.13, -0.012], 0.033), lock([0.01, 0.16, -0.035], [0.076, 0.15, -0.072], [0.122, 0.118, -0.062], 0.03),
      lock([-0.05, 0.152, 0.03], [-0.02, 0.182, -0.005], [0.04, 0.194, -0.045], 0.032), lock([-0.05, 0.15, -0.03], [-0.03, 0.172, -0.06], [0.02, 0.17, -0.098], 0.03),
      lock([-0.09, 0.11, 0.04], [-0.1, 0.142, 0.02], [-0.088, 0.186, -0.012], 0.03), lock([-0.1, 0.1, -0.04], [-0.12, 0.12, -0.05], [-0.13, 0.156, -0.066], 0.028),
      lock([-0.02, 0.145, 0.07], [0.02, 0.15, 0.076], [0.066, 0.13, 0.108], 0.026),
    ], 0.01);
    return (p) => smin(base(p), locks(p), 0.014);
  })(),
  // 俐落短髮:兩側推短、頭頂往前上方抓
  hairB: (() => {
    const base = scalp(0.0085), top = blend([-0.066, -0.033, 0, 0.033, 0.066].flatMap((z, i) => {
      const h = 0.15 - Math.abs(z) * 0.36, k = (i % 2) * 0.008;
      return [lock([0.02, h, z], [0.07, h + 0.004, z], [0.108 - k, h + 0.034 + k - Math.abs(z) * 0.1, z * 1.12], 0.025), lock([-0.05, h + 0.004, z], [-0.008, h + 0.02, z], [0.03 + k, h + 0.05 - Math.abs(z) * 0.15, z * 1.1], 0.026), lock([-0.105, h - 0.03, z * 0.9], [-0.08, h + 0.008, z], [-0.05 - k, h + 0.04 - Math.abs(z) * 0.15, z * 1.08], 0.025)];
    }), 0.012);
    return (p) => smin(base(p), top(p), 0.018);
  })(),
};
/** 頭帶:直接沿著頭圍拉出平整的一圈,不用距離場,邊緣才乾淨。 */
function headband() {
  const out = { name: 'band', pos: [], nor: [], skin: [], idx: [] }, N = 64, R = [0.126, 0.12, 0.113], prof = [[-1, 0], [-0.9, 0.7], [-0.5, 1], [0.5, 1], [0.9, 0.7], [1, 0]];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    prof.forEach(([v, o]) => {
      const y = 0.088 + c * 0.014 + v * 0.0145, k = Math.sqrt(Math.max(0.05, 1 - ((y - 0.034) / R[1]) ** 2)), r = 0.0135 + 0.0045 * o, n = unit([c / R[0], v * 6 * (1 - o * 0.8) + 2.5, s / R[2]]);
      out.pos.push([-0.014 + c * (R[0] * k + r), y, s * (R[2] * k + r)]); out.nor.push(n); out.skin.push(rigid());
    });
    for (let k = 0; k < 5; k++) { const a = i * 6 + k, b = ((i + 1) % N) * 6 + k; out.idx.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  return out;
}

// ---- 手:握拍的手(握把沿 +y)、放鬆的手(手指沿 +y,掌心朝 -z)、拳套(拳頭朝 +y) ----
const grip = blend([
  ell([-0.026, 0, 0], [0.026, 0.045, 0.034]),
  ...[0.033, 0.011, -0.011, -0.032].flatMap((y, i) => { const r = 0.0125 - i * 0.0006, pts = [[-0.02, y, 0.03], [0.012, y, 0.031], [0.03, y - 0.002, 0.006], [0.014, y - 0.003, -0.018]]; return [0, 1, 2].map((k) => cap(pts[k], pts[k + 1], r, r * 0.95)); }),
  cap([-0.022, 0.01, -0.028], [0.008, 0.03, -0.029], 0.0145, 0.012), cap([0.008, 0.03, -0.029], [0.026, 0.044, -0.012], 0.012, 0.0105),
  cap([-0.028, -0.02, 0], [-0.034, -0.05, 0], 0.028, 0.026),
], 0.01);
const palm = blend([
  ell([0, 0.005, 0], [0.036, 0.045, 0.017]), cap([0, -0.05, 0], [0, -0.01, 0], 0.026, 0.025),
  ...[[-0.027, 0.034, 0.05], [-0.009, 0.04, 0.062], [0.01, 0.038, 0.057], [0.027, 0.03, 0.042]].flatMap(([x, y, l], i) => [cap([x, y - 0.012, 0], [x * 1.12, y + l * 0.45, -0.008], 0.0105, 0.0098), cap([x * 1.12, y + l * 0.45, -0.008], [x * 1.12, y + l * 0.8, -0.024 - i * 0.001], 0.0098, 0.0085)]),
  cap([0.024, -0.012, -0.004], [0.047, 0.018, -0.016], 0.014, 0.011), cap([0.047, 0.018, -0.016], [0.05, 0.04, -0.026], 0.011, 0.009),
], 0.009);
const glove = blend([
  ell([0, 0.022, 0], [0.09, 0.1, 0.098]), ell([-0.03, 0.05, 0], [0.072, 0.075, 0.09]), cap([0, -0.095, 0], [0, -0.03, 0], 0.06, 0.066),
  cap([-0.05, -0.02, -0.07], [-0.07, 0.055, -0.062], 0.036, 0.034),
], 0.035);
const cuff = (p) => Math.max(cap([0, -0.12, 0], [0, -0.05, 0], 0.064, 0.069)(p), -0.125 - p[1], p[1] + 0.068);

// ---- 鞋:原點在腳踝 ----
const shoeShape = blend([cap([-0.045, -0.03, 0], [-0.01, -0.02, 0], 0.045, 0.047), cap([0.0, -0.035, 0], [0.115, -0.052, 0], 0.045, 0.036), cap([0, 0.0, 0], [0, 0.03, 0], 0.047, 0.046), ell([0.1, -0.055, 0], [0.065, 0.032, 0.046])], 0.03);
const shoe = (top) => (p) => Math.max(shoeShape(p), p[1] - top, -0.062 - p[1]);
const sole = (p) => Math.max(shoeShape([p[0] * 0.965, Math.max(p[1], -0.05), p[2] * 0.93]) - 0.004, p[1] + 0.056, -0.085 - p[1]);
const lace = (p) => Math.max(shoeShape(p) - 0.0035, Math.abs(p[2]) - 0.017, 0.012 - p[0], p[0] - 0.082, Math.sin(p[0] * 330) * 0.002 - 0.0006, -0.04 - p[1]);

const A = 0.0185, LO = [-0.2, 0.04, -0.68], HI = [0.2, 1.6, 0.68];
const hidden = (p) => { const y = p[1] - H, s = p[2] > 0 ? 1 : -1, { a, b } = J(s).arm; return y > -0.06 && y < 0.44 && (Math.abs(p[2]) < 0.17 || dot(sub(p, a), unit(sub(b, a))) < 0.11); };
const underPants = (bottom) => (p) => p[1] - H < 0.03 && p[1] - H > bottom;
const parts = [
  build('skin', body, LO, HI, A, weights, (p) => p[1] > 0.1 && !hidden(p) && !underPants(-0.24)(p)),
  build('bare', body, LO, HI, A, weights, (p) => p[1] > 0.1 && !underPants(-0.3)(p)),
  build('shirt', shirt, [-0.2, 0.78, -0.42], [0.2, 1.5, 0.42], A, weights),
  build('shorts', shorts, [-0.22, 0.5, -0.3], [0.22, 1.02, 0.3], A, weights),
  build('trunks', trunks, [-0.24, 0.45, -0.32], [0.24, 1.02, 0.32], A, weights),
  build('belt', belt, [-0.2, 0.88, -0.24], [0.2, 1.02, 0.24], 0.015, weights),
  build('sock', sock(0.27), [-0.12, 0.03, -0.25], [0.12, 0.3, 0.25], 0.013, weights),
  build('head', head, [-0.17, -0.17, -0.16], [0.17, 0.19, 0.16], 0.0092),
  build('hairA', hairs.hairA, [-0.2, -0.12, -0.18], [0.2, 0.25, 0.18], 0.0098),
  build('hairB', hairs.hairB, [-0.2, -0.12, -0.18], [0.2, 0.25, 0.18], 0.0098),
  headband(),
  build('grip', grip, [-0.09, -0.1, -0.08], [0.07, 0.08, 0.08], 0.0068),
  build('palm', palm, [-0.09, -0.1, -0.07], [0.09, 0.14, 0.06], 0.0066),
  build('glove', glove, [-0.15, -0.18, -0.15], [0.15, 0.17, 0.15], 0.0145),
  build('cuff', cuff, [-0.1, -0.15, -0.1], [0.1, -0.03, 0.1], 0.0105),
  build('shoe', shoe(0.03), [-0.13, -0.09, -0.09], [0.2, 0.07, 0.09], 0.0085),
  build('boot', shoe(0.075), [-0.13, -0.09, -0.09], [0.2, 0.1, 0.09], 0.0085),
  build('sole', sole, [-0.14, -0.1, -0.09], [0.21, -0.03, 0.09], 0.0115),
  build('lace', lace, [-0.02, -0.06, -0.04], [0.11, 0.04, 0.04], 0.0062),
];

// ---- 觀眾:只要遠遠看得出是人就好,所以是沒有五官的簡單剪影。part 0 衣服、1 皮膚、2 頭髮。面向 +z,原點在胸口 ----
function fan(name, arms) {
  const bodyF = blend([cap([0, -0.46, 0], [0, 0.0, 0], 0.17, 0.16), cap([-0.01, 0.12, -0.11], [-0.01, 0.12, 0.11], 0.085), ...arms.flatMap(([a, b, c]) => [cap(a, b, 0.066, 0.056), cap(b, c, 0.056, 0.05)])], 0.05);
  const headF = blend([ell([0, 0.45, 0], [0.12, 0.14, 0.108]), cap([0, 0.17, 0], [0, 0.36, 0], 0.056)], 0.03);
  const out = { name, pos: [], nor: [], idx: [], part: [] }, B = [[-0.3, -0.7, -0.5], [0.45, 0.95, 0.5]];
  [[bodyF, 0.095, 0], [headF, 0.075, 1]].forEach(([f, step, part]) => {
    const m = build(name + part, f, ...B, step), at = out.pos.length;
    m.pos.forEach((p, i) => { out.pos.push([-p[2], p[1], p[0]]); out.nor.push([-m.nor[i][2], m.nor[i][1], m.nor[i][0]]); out.part.push(part && p[1] > 0.47 + p[0] * 0.6 ? 2 : part); });
    out.idx.push(...m.idx.map((i) => i + at));
  });
  return out;
}
const arms2 = (f) => [1, -1].map(f);
parts.push(
  fan('fanSit', arms2((s) => [[0, 0.13, s * 0.17], [0.05, -0.13, s * 0.24], [0.24, -0.2, s * 0.08]])),
  fan('fanClap', arms2((s) => [[0, 0.13, s * 0.17], [0.13, -0.05, s * 0.26], [0.27, 0.12, s * 0.045]])),
  fan('fanUp', arms2((s) => [[0, 0.14, s * 0.17], [0.05, 0.36, s * 0.32], [0.05, 0.66, s * 0.28]])),
);

pack(new URL('../public/assets/models/body.bin', import.meta.url), parts);
