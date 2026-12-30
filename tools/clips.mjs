// 從 Universal Animation Library(CC0)抽出動作曲線,存成 public/stage/clips.js。
// 用法:node tools/clips.mjs <AnimationLibrary_Godot_Standard.glb>
// 只取遊戲用得到的量:軀幹轉向與前傾、重心、雙手相對兩肩中心的位置、頭的俯仰,單位與 poses.js 相同。
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

globalThis.self = globalThis;
const buf = fs.readFileSync(process.argv[2]);
const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
const root = gltf.scene, mixer = new THREE.AnimationMixer(root), B = (n) => root.getObjectByName(`DEF-${n}`), P = (n) => B(n).getWorldPosition(new THREE.Vector3());
const PICK = { jab: ['Punch_Jab', 'L'], cross: ['Punch_Cross', 'L'], head: ['Hit_Head', 'L'], fall: ['Death01', 'L'] };
const r = (n) => Math.round(n * 1000) / 1000, out = {};
root.updateMatrixWorld(true);
const N = 24;
for (const [name, [clip, lead]] of Object.entries(PICK)) {
  const c = gltf.animations.find((a) => a.name === clip);
  mixer.stopAllAction();
  mixer.clipAction(c).play();
  const o = { time: r(c.duration), twist: [], lean: [], hipX: [], drop: [], nx: [], ny: [], nz: [], fx: [], fy: [], fz: [], nod: [], ax: [], bx: [] };
  for (let i = 0; i <= N; i++) {
    mixer.setTime(Math.min(c.duration * 0.9999, (c.duration * i) / N));
    root.updateMatrixWorld(true);
    const L = lead, R = L === 'L' ? 'R' : 'L', side = L === 'L' ? -1 : 1; // 前手在 +x(角色面向 +z),映到 near(+z)
    const sl = P(`upper_arm${L}`), sr = P(`upper_arm${R}`), mid = sl.clone().add(sr).multiplyScalar(0.5), hip = P('hips'), hl = P(`hand${L}`), hr = P(`hand${R}`), head = P('head'), neck = P('neck'), tip = B('head').localToWorld(new THREE.Vector3(0, 0.2, 0));
    const d = sl.clone().sub(sr), spine = mid.clone().sub(hip);
    const put = (h) => [h.z - mid.z, h.y - mid.y, -side * (h.x - mid.x)];
    const n = put(hl), f = put(hr);
    o.twist.push(r(Math.atan2(d.z, Math.abs(d.x) * Math.sign(-side * d.x)))); o.lean.push(r(Math.atan2(spine.z, spine.y))); o.hipX.push(r(hip.z)); o.drop.push(r(hip.y));
    o.nx.push(r(n[0])); o.ny.push(r(n[1])); o.nz.push(r(n[2])); o.fx.push(r(f[0])); o.fy.push(r(f[1])); o.fz.push(r(f[2]));
    o.nod.push(r(Math.atan2(tip.z - head.z, tip.y - head.y))); o.ax.push(r(P(`foot${L}`).z)); o.bx.push(r(P(`foot${R}`).z));
  }
  out[name] = o;
}

// 出拳:正規化成 0(架式)→ 1(完全伸直)。turn 是身體、reach 是拳頭,各分成出去(out)與收回(back)
const punch = (o, hand, from) => {
  const unit = (list) => { const a = list[from], b = list.reduce((m, v) => (Math.abs(v - a) > Math.abs(m - a) ? v : m), a); return list.map((v) => r((v - a) / (b - a))); };
  const turn = unit(o.twist), reach = unit(o[hand]), peak = reach.indexOf(1);
  const cut = (l) => ({ out: [...l.slice(from, peak), 1], back: [1, ...l.slice(peak + 1, -1), 0] });
  return { turn: cut(turn), reach: cut(reach) };
};
const h = out.head, nod = h.nod.map((v) => r((v - h.nod.at(-1)) / (Math.min(...h.nod) - h.nod.at(-1)))), f = out.fall, till = 16;
const fall = { time: r((f.time * till) / N), crouch: f.drop.map((v) => r((0.9 - v) / 0.26)) };
for (const k of ['twist', 'lean', 'hipX', 'nx', 'ny', 'nz', 'fx', 'fy', 'fz', 'ax', 'bx']) fall[k] = f[k];
for (const k in fall) if (Array.isArray(fall[k])) fall[k] = fall[k].slice(0, till + 1);
const data = { jab: punch(out.jab, 'nx', 3), cross: punch(out.cross, 'fx', 3), snap: nod, fall };
fs.writeFileSync(new URL('../public/stage/clips.js', import.meta.url), `// 由 tools/clips.mjs 產生,來源 Universal Animation Library(Quaternius,CC0)。請勿手改。
export const CLIPS = ${JSON.stringify(data).replace(/"(\w+)":/g, '$1:').replace(/([}\]]),(\w+:)/g, '$1,\n  $2')};

/** 在一串等間隔的取樣之間內插,u 為 0~1。 */
export function sample(list, u) {
  const x = Math.max(0, Math.min(1, u)) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(x));
  return list[i] + (list[i + 1] - list[i]) * (x - i);
}
`);
console.log('已寫入 public/stage/clips.js');
