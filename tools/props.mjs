// 從 Lowpoly Concert Props(CC0)挑出燈架、聚光燈與喇叭,壓成 public/assets/models/props.bin。
// 用法:node tools/props.mjs <concert.gltf>
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { pack } from './pack.mjs';

globalThis.self = globalThis;
globalThis.ProgressEvent ??= class { };
const gltf = await new GLTFLoader().parseAsync(fs.readFileSync(process.argv[2], 'utf8'), '');
gltf.scene.updateMatrixWorld(true);
if (process.argv[3] === 'list') {
  for (const n of gltf.scene.children) {
    const b = new THREE.Box3().setFromObject(n), s = b.getSize(new THREE.Vector3());
    let tris = 0, mats = new Set();
    n.traverse((m) => { if (m.isMesh) { tris += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3; mats.add(m.material.name); } });
    console.log(n.name.padEnd(22), s.toArray().map((x) => x.toFixed(2)).join(' x '), tris, [...mats].join(','));
  }
}
else {
  // 顏色分四類,執行時用一個材質就能畫:0 黑、1 金屬、2 淺灰、3 發光
  const kind = (m) => (m.name === 'Glow' || m.name === 'Material.003' || m.name === 'Material.007' ? 3 : /MetalStruss|^Metal$/.test(m.name) ? 1 : m.name === 'LightGrey' ? 2 : 0);
  const take = (name, out) => {
    const node = gltf.scene.getObjectByName(name), box = new THREE.Box3().setFromObject(node), c = box.getCenter(new THREE.Vector3()), list = [];
    node.traverse((m) => {
      if (!m.isMesh) return;
      let g = m.geometry.clone().applyMatrix4(m.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      if (!g.index) g = mergeVertices(g);
      g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(kind(m.material)), 1));
      list.push(g);
    });
    const g = mergeGeometries(list), { position: p, normal: n, part } = g.attributes;
    g.translate(-c.x, out === 'spot' || out === 'panel' ? -box.max.y : -box.min.y, -c.z);
    const rows = (a) => Array.from({ length: a.count }, (_, i) => [a.getX(i), a.getY(i), a.getZ(i)]);
    console.log(out, p.count, '頂點', g.index.count / 3, '面');
    return { name: out, pos: rows(p), nor: rows(n), part: [...part.array], idx: [...g.index.array] };
  };
  pack(new URL('../public/assets/models/props.bin', import.meta.url), [take('truss_structure001', 'truss'), take('spotlight002', 'spot'), take('spotlight004', 'panel'), take('speaker005', 'speaker')], 1900);
}
