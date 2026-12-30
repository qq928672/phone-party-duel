// 選手外觀:讀取綁好骨架的身體模型,上布料與皮革材質,每格把骨頭擺到動作算出來的關節上。
import * as THREE from 'three';
import { REST, BONES } from './rig.js';

let parts = null, maps = {}, light = false;
const load = async (name) => decode(await (await fetch(`/assets/models/${name}.bin`)).arrayBuffer());
export async function loadBody(textures = {}, lite = false) {
  maps = textures;
  light = lite;
  parts ??= await load('body');
  return parts;
}
export const loadProps = () => load('props');
export const ready = () => Boolean(parts);

function decode(buf) {
  const size = new DataView(buf).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size))), o = 4 + size, out = {};
  for (const m of list) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(m.n * 3), raw = new Int16Array(buf, o + m.pos, m.n * 3);
    for (let i = 0; i < raw.length; i++) pos[i] = raw[i] / m.unit;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const packed = new THREE.InterleavedBuffer(new Int8Array(buf, o + m.nor, m.n * 4), 4);
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(packed, 3, 0, true));
    if (m.part) g.setAttribute('part', new THREE.InterleavedBufferAttribute(packed, 1, 3)); // 顏色分類,放在法線的第四格
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, o + m.idx, m.count), 1));
    if (m.si !== undefined) {
      g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf, o + m.si, m.n * 4), 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buf, o + m.sw, m.n * 4), 4, true));
    }
    out[m.name] = g;
  }
  return out;
}

/** 依休息姿勢的位置貼圖(沒有 UV):布紋跟著布料走。paint 是上色的 GLSL,可用 q(位置)、nq(法線)、c(顏色)。 */
function fabric(color, { roughness = 0.75, tile = 7, normal = null, rough = null, depth = 1, paint = '', extra = {} } = {}) {
  if (light) for (const k of Object.keys(extra)) delete extra[k]; // 手機省掉絨光與亮漆層
  const m = new (light ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial)({ color, roughness, normalMap: normal, roughnessMap: rough, ...extra });
  if (normal) m.normalScale.setScalar(depth);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest, vRestN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = normal;');
    const full = sh.fragmentShader.replace(/#include <(normal_fragment_begin|normal_fragment_maps|roughnessmap_fragment)>/g, (_, k) => THREE.ShaderChunk[k]).replace(/vNormalMapUv|vRoughnessMapUv/g, 'fuv');
    sh.fragmentShader = full.replace('#include <common>', '#include <common>\nvarying vec3 vRest, vRestN;')
      .replace('#include <map_fragment>', `vec3 q = vRest, nq = normalize(vRestN);
        vec2 fuv = (abs(nq.x) > abs(nq.z) ? q.zy : q.xy) * ${tile.toFixed(1)};
        { vec3 c = diffuseColor.rgb; ${paint} diffuseColor.rgb = c; }`);
  };
  m.customProgramCacheKey = () => `${paint}|${tile}|${Boolean(normal)}|${Boolean(rough)}`;
  return m;
}

/** 皮膚:關節和臉頰偏紅、邊緣有柔光,看起來才不像塑膠。 */
const skinPaint = (extra = '') => `float joint = smoothstep(.07, .0, distance(q.yz, vec2(.42, sign(q.z) * .11))); c = mix(c, c * vec3(1.05, .78, .74), joint * .5); ${extra}`;

/** 五官:畫在一張 2×2 的貼圖上(四種表情),從正前方投影到臉上。 */
function drawFace(slot, team) {
  const S = 512, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = S * 2;
  const hair = '#' + new THREE.Color(team.hair).getHexString(), iris = slot ? ['#2a1509', '#7a4a22'] : ['#23180f', '#6b4a2a'], lash = '#1d1210';
  const line = (w, color, draw) => { g.lineWidth = w; g.strokeStyle = color; g.lineCap = g.lineJoin = 'round'; g.beginPath(); draw(); g.stroke(); };
  for (let mood = 0; mood < 4; mood++) {
    g.save();
    g.beginPath(); g.rect((mood % 2) * S, (mood >> 1) * S, S, S); g.clip();
    g.translate((mood % 2) * S + S / 2, (mood >> 1) * S + S / 2);
    for (const s of [1, -1]) {
      g.save();
      g.scale(s, 1);
      const blush = g.createRadialGradient(112, 74, 4, 112, 74, 52); // 臉頰
      blush.addColorStop(0, 'rgba(226,92,70,' + (mood === 3 ? 0.42 : 0.26) + ')'); blush.addColorStop(1, 'rgba(226,92,70,0)');
      g.fillStyle = blush; g.fillRect(50, 14, 130, 120);
      const x = 82, y = 2;
      g.translate(x, y); g.scale(1.2, 1.24); g.translate(-x, -y);
      if (mood === 0) {
        g.save();
        g.beginPath(); g.moveTo(x - 39, y + 6); g.bezierCurveTo(x - 34, y - 38, x + 26, y - 42, x + 40, y - 6); g.bezierCurveTo(x + 36, y + 34, x - 26, y + 40, x - 39, y + 6); g.closePath();
        g.fillStyle = '#fbf8f4'; g.fill(); g.clip();
        const shade = g.createLinearGradient(0, y - 36, 0, y); shade.addColorStop(0, 'rgba(70,50,60,.42)'); shade.addColorStop(1, 'rgba(70,50,60,0)');
        const eye = g.createLinearGradient(0, y - 30, 0, y + 30); eye.addColorStop(0, iris[0]); eye.addColorStop(1, iris[1]);
        g.fillStyle = eye; g.beginPath(); g.ellipse(x - 1, y - 1, 25, 29, 0, 0, 7); g.fill();
        g.fillStyle = '#0c0706'; g.beginPath(); g.ellipse(x - 1, y - 2, 12, 15, 0, 0, 7); g.fill();
        g.fillStyle = shade; g.fillRect(x - 44, y - 44, 90, 46);
        g.restore();
        g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x - 1 + s * 9, y - 13, 7.5, 9, 0, 0, 7); g.fill(); // 反光在同一側
        g.globalAlpha = 0.55; g.beginPath(); g.arc(x - 1 - s * 9, y + 13, 4.5, 0, 7); g.fill(); g.globalAlpha = 1;
        line(9, lash, () => { g.moveTo(x - 39, y + 4); g.bezierCurveTo(x - 32, y - 38, x + 26, y - 42, x + 42, y - 8); }); // 上睫毛
        line(3, 'rgba(90,45,35,.4)', () => { g.moveTo(x - 26, y + 25); g.quadraticCurveTo(x + 4, y + 36, x + 30, y + 18); });
      } else if (mood === 1) line(9, lash, () => { g.moveTo(x - 38, y + 8); g.quadraticCurveTo(x, y + 26, x + 40, y + 4); });
      else if (mood === 2) line(11, lash, () => { g.moveTo(x + 34, y - 20); g.lineTo(x - 24, y + 4); g.lineTo(x + 34, y + 24); });
      else line(11, lash, () => { g.moveTo(x - 36, y + 14); g.quadraticCurveTo(x + 2, y - 36, x + 40, y + 10); });
      // 眉毛:內粗外細
      const by = [-53, -50, -42, -62][mood], tilt = [7, 4, 20, -6][mood];
      g.fillStyle = hair; g.beginPath(); g.moveTo(x - 40, by + tilt - 6); g.quadraticCurveTo(x - 4, by - 22, x + 46, by - 2); g.quadraticCurveTo(x, by - 7, x - 38, by + tilt + 8); g.quadraticCurveTo(x - 46, by + tilt + 2, x - 40, by + tilt - 6); g.fill();
      g.restore();
    }
    if (mood < 2) { // 自信的微笑
      line(7, '#7d2f26', () => { g.moveTo(-34, 124); g.quadraticCurveTo(2, 143, 38, 119); });
      line(5, 'rgba(125,47,38,.75)', () => { g.moveTo(38, 119); g.quadraticCurveTo(43, 116, 44, 111); });
      line(6, 'rgba(150,60,45,.25)', () => { g.moveTo(-13, 151); g.quadraticCurveTo(2, 156, 17, 150); });
    } else {
      const happy = mood === 3;
      g.save();
      g.beginPath();
      if (happy) { g.moveTo(-48, 108); g.quadraticCurveTo(0, 124, 48, 108); g.quadraticCurveTo(38, 166, 0, 166); g.quadraticCurveTo(-38, 166, -48, 108); } else { g.moveTo(-32, 124); g.quadraticCurveTo(0, 104, 32, 124); g.quadraticCurveTo(36, 150, 0, 148); g.quadraticCurveTo(-36, 150, -32, 124); }
      g.closePath(); g.fillStyle = '#5a1518'; g.fill(); g.clip();
      g.fillStyle = '#fff'; if (happy) { g.beginPath(); g.ellipse(0, 106, 44, 21, 0, 0, 7); g.fill(); } else g.fillRect(-40, 104, 80, 22);
      if (happy) { g.fillStyle = '#d8605a'; g.beginPath(); g.ellipse(0, 168, 26, 17, 0, 0, 7); g.fill(); }
      g.restore();
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}
function faceMaterial(slot, team) {
  const m = fabric(team.skin, { roughness: 0.55, paint: `
    vec2 fp = vec2(.5 - q.z / .256, .5 + (q.y + .004) / .256);
    vec2 cell = vec2(mod(uMood, 2.), 1. - floor(uMood / 2.));
    vec4 art = texture2D(uArt, (clamp(fp, .01, .99) + cell) * .5);
    c = mix(c, c * vec3(1.05, .76, .7), smoothstep(.034, .0, distance(q, vec3(.13, -.028, 0.))) * .4); // 鼻頭微紅
    c = mix(c, art.rgb, art.a * smoothstep(.12, .3, nq.x) * step(.0, q.x));`, extra: { sheen: 0.3, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xff9a78) } });
  const mood = { value: 0 }, art = { value: drawFace(slot, team) }, base = m.onBeforeCompile;
  m.userData.mood = mood;
  m.onBeforeCompile = (sh) => {
    base(sh);
    Object.assign(sh.uniforms, { uMood: mood, uArt: art });
    sh.fragmentShader = 'uniform float uMood; uniform sampler2D uArt;\n' + sh.fragmentShader;
  };
  return m;
}

export function makeBody(slot, gear, team) {
  const boxer = gear === 'glove', group = new THREE.Group();
  const M = {
    skin: fabric(team.skin, { roughness: 0.52, paint: skinPaint(), extra: { sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xff9a78) } }),
    face: faceMaterial(slot, team),
    jersey: fabric(team.main, { roughness: 0.82, normal: maps.clothNormal, depth: 0.7, tile: 6, paint: `
      float chest = smoothstep(.0025, .0, abs(q.y - 1.215 - abs(q.z) * .16) - .021); c = mix(c, vec3(.93), chest * step(abs(q.z), .2));
      float thin = smoothstep(.0025, .0, abs(q.y - 1.168 - abs(q.z) * .16) - .006); c = mix(c, vec3(.93), thin * step(abs(q.z), .2));
      c *= mix(.86, 1., smoothstep(.83, .86, q.y));
      c = mix(c, vec3(.93), smoothstep(.0, .003, abs(q.z) - .306)); // 袖口
      c = mix(c, vec3(.93), smoothstep(.083, .08, length(vec3(q.x - .02, (q.y - 1.425) * .9, q.z * .92)))); // 領口
      `, extra: { sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color(team.main) } }),
    shorts: fabric(boxer ? team.main : 0x17191f, { roughness: boxer ? 0.38 : 0.8, normal: boxer ? null : maps.clothNormal, depth: 0.7, tile: 6, paint: `c = mix(c, vec3(.94), smoothstep(.0, .003, .016 - abs(atan(q.x, abs(q.z) - .09)) * .1) * step(q.y, .93));`, extra: boxer ? { sheen: 1, sheenRoughness: 0.3, sheenColor: new THREE.Color(0xffffff).multiplyScalar(0.35) } : {} }),
    leather: fabric(team.main, { roughness: 0.42, normal: maps.leatherNormal, depth: 0.55, tile: 5, extra: { clearcoat: 0.45, clearcoatRoughness: 0.35 } }),
    white: new THREE.MeshStandardMaterial({ color: 0xf1f1ee, roughness: 0.7 }), black: new THREE.MeshStandardMaterial({ color: 0x17181d, roughness: 0.55 }),
    hair: new THREE.MeshStandardMaterial({ color: team.hair, roughness: 0.62 }), shoe: new THREE.MeshStandardMaterial({ color: boxer ? 0x1a1b21 : team.main, roughness: 0.5 }),
    cloth: new THREE.MeshStandardMaterial({ color: team.main, roughness: 0.85 }),
  };
  const mesh = (parent, name, material) => {
    const m = new THREE.Mesh(parts[name], material);
    m.castShadow = !['band', 'lace', 'sole', 'cuff'].includes(name);
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  // ---- 蒙皮:骨頭都平放在同一層,位置直接用算好的關節 ----
  const bones = BONES.map((name) => { const b = new THREE.Bone(); b.name = name; group.add(b); return b; });
  const skeleton = new THREE.Skeleton(bones, restMatrices().map((m) => m.clone().invert()));
  const skinned = (name, material) => {
    const m = new THREE.SkinnedMesh(parts[name], material);
    m.castShadow = name !== 'belt' && name !== 'sock';
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.bind(skeleton, new THREE.Matrix4());
    group.add(m);
  };
  if (boxer) { skinned('bare', M.skin); skinned('trunks', M.shorts); skinned('belt', M.white); }
  else { skinned('skin', M.skin); skinned('shirt', M.jersey); skinned('shorts', M.shorts); }
  skinned('sock', M.white);

  // ---- 頭:微微轉向鏡頭,觀眾看得到表情 ----
  const head = new THREE.Group(), face = new THREE.Group();
  face.rotation.y = light ? 0 : -0.5; // 手機是正面看對手,不用側臉
  face.scale.setScalar(1.15);
  face.position.y = -0.014;
  head.add(face);
  mesh(face, 'head', M.face);
  mesh(face, slot ? 'hairB' : 'hairA', M.hair);
  mesh(face, 'band', boxer ? M.cloth : M.white);
  group.add(head);

  const hands = [1, -1].map((side) => {
    const h = new THREE.Group();
    if (boxer) { mesh(h, 'glove', M.leather); mesh(h, 'cuff', M.white); } else mesh(h, side > 0 ? 'grip' : 'palm', M.skin);
    if (side < 0 || boxer) h.scale.z = -side; // 左右手鏡射
    group.add(h);
    return h;
  });
  const feet = [1, -1].map(() => {
    const f = new THREE.Group();
    mesh(f, boxer ? 'boot' : 'shoe', M.shoe); mesh(f, 'sole', M.white); mesh(f, 'lace', M.white);
    group.add(f);
    return f;
  });
  return { group, bones, skeleton, head, hands, feet, mood: M.face.userData.mood, blink: Math.random() * 3 };
}

// ---- 擺骨頭 ----
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), basis = new THREE.Matrix4(), half = new THREE.Vector3();
/** 以骨頭方向為 y、關節轉軸為 z 的方位。 */
function orient(dir, hinge, q) {
  Y.copy(dir).normalize();
  Z.copy(hinge).addScaledVector(Y, -hinge.dot(Y)).normalize();
  X.crossVectors(Y, Z);
  return q.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
}
/** 一條手臂或腿:上段、中間輔助骨、下段。hinge 是彎曲的轉軸。 */
function limb(set, at, a, b, c, hinge) {
  const up = new THREE.Vector3().subVectors(b, a).normalize(), lo = new THREE.Vector3().subVectors(c, b).normalize(), q = new THREE.Quaternion();
  set(at, a, orient(up, hinge, q));
  set(at + 1, b, orient(half.addVectors(up, lo), hinge, q));
  set(at + 2, b, orient(lo, hinge, q));
}
/** 轉軸:由彎曲的方向決定;幾乎打直時沿用傳入的方向。 */
export function hingeOf(a, b, c, pole, out) {
  const d = half.subVectors(c, a).normalize(), n = X.subVectors(b, a);
  n.addScaledVector(d, -n.dot(d));
  if (n.length() < 0.012) n.copy(pole).addScaledVector(d, -pole.dot(d));
  return out.crossVectors(d, n.normalize());
}
const vec = (a) => new THREE.Vector3(...a);
let rest = null;
function restMatrices() {
  if (rest) return rest;
  rest = BONES.map(() => new THREE.Matrix4());
  const set = (i, p, q) => rest[i].compose(p, q, new THREE.Vector3(1, 1, 1)), hip = vec(REST.hip), hinge = new THREE.Vector3();
  for (const i of [0, 1]) set(i, hip, new THREE.Quaternion());
  set(2, hip.clone().add(new THREE.Vector3(0.0, 0.56, 0)), new THREE.Quaternion());
  [REST.near, REST.far].forEach((s, k) => {
    const [a, b, c] = [s.arm.a, s.arm.b, s.arm.c].map(vec), [h, n, f] = [s.leg.a, s.leg.b, s.leg.c].map(vec);
    limb(set, 3 + k * 6, a, b, c, hingeOf(a, b, c, new THREE.Vector3(-1, 0, 0), hinge));
    limb(set, 6 + k * 6, h, n, f, hingeOf(h, n, f, new THREE.Vector3(1, 0, 0), hinge));
  });
  return rest;
}

const Q = new THREE.Quaternion(), H = new THREE.Vector3(), ONE = new THREE.Vector3(0, 1, 0), E = new THREE.Euler();
/** a: Athlete,關節都已經算好;p: 姿勢。 */
export function poseBody(skin, a, p) {
  const { bones } = skin, set = (i, at, q) => { bones[i].position.copy(at); bones[i].quaternion.copy(q); };
  // 骨盆只跟著轉一半、前傾一點點,腰才會彎,不是整塊倒下去
  set(0, a.torso.position, Q.setFromEuler(E.set(0, p.twist * 0.5, -p.lean * 0.45, 'ZYX')));
  set(1, a.torso.position, a.torso.quaternion);
  const neck = H.set(0, 0.56, 0).applyMatrix4(a.torso.matrix).clone();
  set(2, neck, Q.copy(a.torso.quaternion).slerp(a.head.quaternion, 0.6));
  a.arms.forEach((arm, k) => limb(set, 3 + k * 6, arm.shoulder, arm.elbow, arm.hand.position, hingeOf(arm.shoulder, arm.elbow, arm.hand.position, arm.pole, H)));
  a.legs.forEach((leg, k) => limb(set, 6 + k * 6, leg.hip, leg.knee, leg.foot.position, hingeOf(leg.hip, leg.knee, leg.foot.position, leg.pole, H)));
  skin.head.position.copy(a.head.position);
  skin.head.quaternion.copy(a.head.quaternion);
  skin.hands.forEach((h, k) => {
    const arm = a.arms[k];
    h.position.copy(arm.hand.position);
    if (k === 0 && a.tipLength) h.quaternion.copy(a.tool.quaternion);
    else { hingeOf(arm.shoulder, arm.elbow, arm.hand.position, arm.pole, H); orient(half.subVectors(arm.hand.position, arm.elbow).clone(), H.clone(), h.quaternion); }
  });
  skin.feet.forEach((f, k) => { f.position.copy(a.legs[k].foot.position); f.rotation.set(0, (k ? 1 : -1) * 0.22 + p.twist * 0.12, a.legs[k].foot.rotation.z, 'YXZ'); });
}
/** 表情:0 平常、1 閉眼、2 挨打、3 開心;平常時會自己眨眼。 */
export function setFace(skin, time, mood = 0) {
  skin.mood.value = mood || ((time + skin.blink) % 3.4 < 0.13 ? 1 : 0);
}
