// 選手的骨架:骨頭清單與休息姿勢的關節位置(公尺)。tools/body.mjs 用它產生模型,athlete.js 用它驅動。
const along = (a, dir, l) => { const n = Math.hypot(...dir); return a.map((v, i) => v + (dir[i] / n) * l); };
const limbs = (s) => {
  const a = [0, 1.33, 0.19 * s], b = along(a, [-0.1, -0.7, 0.71 * s], 0.31), c = along(b, [0.16, -0.72, 0.66 * s], 0.3);
  const h = [0, 0.85, 0.095 * s], k = along(h, [0.05, -1, 0.03 * s], 0.43), f = along(k, [-0.06, -1, 0.01 * s], 0.42);
  return { arm: { a, b, c }, leg: { a: h, b: k, c: f } };
};
export const REST = { hip: [0, 0.9, 0], near: limbs(1), far: limbs(-1) };
export const BONES = ['hips', 'chest', 'head', 'upperN', 'elbowN', 'foreN', 'thighN', 'kneeN', 'shinN', 'upperF', 'elbowF', 'foreF', 'thighF', 'kneeF', 'shinF'];
