// 選手模型:全部用程式組出來,關節用 IK 計算,所以球拍和拳頭能準確對到擊球點。
// 座標以「面對的方向」為 +x、向上為 +y、靠近鏡頭為 +z;左右選手用鏡射處理。
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const UPPER = 0.31, FORE = 0.3, THIGH = 0.43, SHIN = 0.42;
export const TEAM = [
  { main: 0xe23a24, dark: 0x8f1d0f, skin: 0xe9b189, hair: 0x2b1a14, css: '#FF5A41' },
  { main: 0x2450d8, dark: 0x142b78, skin: 0xc68a5e, hair: 0x14151a, css: '#5E8BFF' },
];

/** 兩端半徑不同的膠囊,原點在下端關節。 */
function limb(r0, r1, len, seg = 18) {
  const pts = [];
  for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(0, Math.cos(a) * r0), Math.sin(a) * r0)); }
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(0, Math.cos(a) * r1), len + Math.sin(a) * r1)); }
  return new THREE.LatheGeometry(pts, seg);
}
function lathe(rows, sx, sz) {
  const g = new THREE.LatheGeometry(rows.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  g.scale(sx, 1, sz);
  g.computeVertexNormals();
  return g;
}
const mat = (color, roughness = 0.6, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

const v = Array.from({ length: 8 }, () => new THREE.Vector3());

export class Athlete {
  constructor(slot, gear) {
    const t = TEAM[slot];
    this.slot = slot;
    this.gear = gear;
    this.root = new THREE.Group();
    this.root.scale.x = slot ? -1 : 1;
    this.body = new THREE.Group();
    this.root.add(this.body);

    const boxer = gear === 'glove';
    const M = {
      skin: mat(t.skin, 0.55), cloth: mat(t.main, 0.72), dark: mat(t.dark, 0.75), hair: mat(t.hair, 0.8),
      black: mat(0x17181d, 0.6), white: mat(0xf4f4f2, 0.55), leather: mat(t.main, 0.28, { metalness: 0.05 }),
    };
    const add = (parent, geo, m, pos, scale) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (pos) mesh.position.set(...pos);
      if (scale) mesh.scale.set(...scale);
      parent.add(mesh);
      return mesh;
    };
    const ball = (r) => new THREE.SphereGeometry(r, 20, 14);

    // 軀幹
    this.torso = new THREE.Group();
    this.body.add(this.torso);
    add(this.torso, lathe([[0.001, -0.02], [0.125, 0], [0.122, 0.12], [0.145, 0.28], [0.152, 0.38], [0.125, 0.47], [0.06, 0.525], [0.05, 0.6], [0.001, 0.6]], 0.92, 1.32), boxer ? M.skin : M.cloth);
    add(this.torso, lathe([[0.001, -0.12], [0.15, -0.11], [0.15, -0.02], [0.13, 0.05], [0.001, 0.05]], 1, 1.24), boxer ? M.cloth : M.black);
    add(this.torso, lathe([[0.131, 0.02], [0.136, 0.03], [0.136, 0.065], [0.128, 0.075]], 0.98, 1.27), M.white); // 腰帶
    if (!boxer) {
      const stripe = add(this.torso, lathe([[0.1475, 0.27], [0.1555, 0.33], [0.1562, 0.36], [0.15, 0.4]], 0.925, 1.325), M.white); // 胸前橫條
      stripe.castShadow = false;
    }
    add(this.torso, limb(0.052, 0.05, 0.12), M.skin, [0.005, 0.5, 0]);

    // 頭:微微轉向鏡頭,觀眾看得到表情
    this.head = new THREE.Group();
    this.body.add(this.head);
    const face = new THREE.Group();
    face.rotation.y = -0.55;
    this.head.add(face);
    add(face, ball(0.15), M.skin, null, [0.95, 1.06, 0.92]);
    const hair = add(face, new THREE.SphereGeometry(0.163, 28, 16, 0, 7, 0, 1.72), M.hair, [-0.01, 0.016, 0], [1, 1.08, 0.99]);
    hair.rotation.z = 0.36;
    for (const [x, y, z, r] of [[0.1, 0.135, 0.05, 0.05], [0.115, 0.125, -0.02, 0.05], [0.06, 0.16, 0.02, 0.07], [0, 0.165, -0.01, 0.075]]) add(face, ball(r), M.hair, [x, y, z], [1.1, 0.75, 1.1]); // 瀏海
    for (const z of [-1, 1]) {
      add(face, ball(0.021), M.black, [0.133, 0.0, z * 0.052], [0.5, 1.3, 1]);
      add(face, ball(0.03), M.skin, [-0.01, -0.012, z * 0.143], [0.8, 1.1, 0.6]);
      const brow = add(face, limb(0.0085, 0.0085, 0.04, 8), M.hair, [0.139, 0.048, z * 0.03]);
      brow.rotation.x = z * 1.35;
    }
    add(face, ball(0.02), M.skin, [0.146, -0.03, 0], [1, 1, 0.9]);
    const band = add(face, new THREE.TorusGeometry(0.155, 0.017, 10, 36), boxer ? M.cloth : M.white, [0, 0.075, 0], [0.97, 0.95, 1]);
    band.rotation.x = Math.PI / 2;

    // 四肢:near = 靠鏡頭側
    this.arms = [1, -1].map((side) => {
      const upper = add(this.body, limb(0.056, 0.046, UPPER), M.skin);
      if (!boxer) add(upper, limb(0.078, 0.066, 0.13), M.cloth);
      else add(upper, ball(0.07), M.skin);
      const fore = add(this.body, limb(0.047, 0.036, FORE), M.skin);
      const hand = new THREE.Group();
      this.body.add(hand);
      if (boxer) {
        add(hand, ball(0.112), M.leather, [0.02, 0.02, 0], [1.12, 1, 0.92]);
        add(hand, ball(0.05), M.leather, [0.03, 0.06, side * -0.07], [1.3, 0.9, 0.9]);
        add(fore, limb(0.062, 0.066, 0.08), M.white, [0, 0.16, 0]);
      } else {
        add(hand, ball(0.052), M.skin, null, [1, 1.1, 0.85]);
        if (side === -1) add(fore, limb(0.043, 0.043, 0.035), M.white, [0, 0.22, 0]);
      }
      return { side, upper, fore, hand };
    });
    this.legs = [1, -1].map((side) => {
      const thigh = add(this.body, limb(0.088, 0.062, THIGH), M.skin);
      add(thigh, limb(0.112, 0.1, 0.2), boxer ? M.cloth : M.black);
      const shin = add(this.body, limb(0.063, 0.042, SHIN), M.skin);
      add(shin, limb(0.055, 0.05, boxer ? 0.2 : 0.12), M.white, [0, boxer ? 0.22 : 0.3, 0]);
      const foot = new THREE.Group();
      this.body.add(foot);
      const shoe = add(foot, limb(0.056, 0.048, 0.15), boxer ? M.black : M.cloth, [-0.035, -0.012, 0], [1, 1, 0.92]);
      shoe.rotation.z = -Math.PI / 2;
      add(foot, new THREE.CapsuleGeometry(0.052, 0.155, 6, 14), M.white, [0.045, -0.052, 0], [1, 0.42, 1]).rotation.z = Math.PI / 2;
      foot.children[1].scale.set(0.42, 1, 1);
      return { side, thigh, shin, foot };
    });

    // 球拍
    this.tool = new THREE.Group();
    this.tipLength = 0;
    if (gear === 'paddle') {
      add(this.tool, limb(0.016, 0.014, 0.1, 10), mat(0x9a6536, 0.5), [0, -0.03, 0]);
      const blade = new THREE.CylinderGeometry(0.095, 0.095, 0.014, 36);
      blade.rotateZ(Math.PI / 2);
      add(this.tool, blade, mat(0xb98a55, 0.5), [0, 0.165, 0], [1, 1.1, 1]);
      for (const s of [1, -1]) {
        const rubber = new THREE.CylinderGeometry(0.091, 0.091, 0.006, 36);
        rubber.rotateZ(Math.PI / 2);
        add(this.tool, rubber, mat(s > 0 ? t.main : 0x101114, 0.4), [s * 0.01, 0.168, 0], [1, 1.09, 1]);
      }
      this.tipLength = 0.17;
    } else if (gear === 'racket') {
      add(this.tool, limb(0.018, 0.016, 0.14, 10), M.black, [0, -0.06, 0]);
      add(this.tool, limb(0.007, 0.007, 0.28, 8), mat(0xdfe3ea, 0.25, { metalness: 0.7 }), [0, 0.08, 0]);
      const rim = new THREE.TorusGeometry(0.115, 0.009, 8, 40);
      rim.rotateY(Math.PI / 2);
      add(this.tool, rim, mat(t.main, 0.3, { metalness: 0.3 }), [0, 0.5, 0], [1, 1.25, 1]);
      const net = new THREE.PlaneGeometry(0.23, 0.29);
      net.rotateY(Math.PI / 2);
      const strings = new THREE.Mesh(net, new THREE.MeshBasicMaterial({ map: stringTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      strings.position.y = 0.5;
      this.tool.add(strings);
      this.tipLength = 0.5;
    }
    if (this.tipLength) this.body.add(this.tool);
  }

  span(mesh, a, b) {
    mesh.position.copy(a);
    mesh.quaternion.setFromUnitVectors(UP, v[7].subVectors(b, a).normalize());
  }

  /** 兩節 IK:回傳中間關節,並把 b 拉回構得到的範圍。 */
  bend(a, b, l1, l2, pole, out) {
    const d = v[5].subVectors(b, a);
    const len = THREE.MathUtils.clamp(d.length(), 0.05, l1 + l2 - 0.004);
    d.normalize();
    b.copy(a).addScaledVector(d, len);
    const k = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
    const h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
    const n = v[6].copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    return out.copy(a).addScaledVector(d, k).addScaledVector(n, h);
  }

  /** p 的欄位見 poses.js */
  apply(p) {
    this.root.position.set(p.x, p.y, p.z);
    this.root.rotation.y = this.slot ? -p.yaw : p.yaw;
    this.body.rotation.z = p.fall * 1.45;
    this.body.position.set(-0.25 * p.fall, 0.13 * p.fall, 0);

    // 腳跨太開時自動降低重心,腳底才不會離地
    let hipY = 0.9 - 0.26 * p.crouch;
    for (const [x, y] of [[p.ax, p.ay], [p.bx, p.by]]) hipY = Math.min(hipY, 0.135 + y + Math.sqrt(Math.max(0.05, 0.7 - (x - p.hipX) ** 2)));
    this.torso.position.set(p.hipX, hipY, 0);
    this.torso.rotation.set(0, p.twist, -p.lean, 'ZYX');
    this.torso.updateMatrix();
    const center = v[0].set(0, 0.46, 0).applyMatrix4(this.torso.matrix);
    const neck = v[1].set(0, 0.56, 0).applyMatrix4(this.torso.matrix);
    this.head.position.set(neck.x + 0.03 + Math.sin(p.lean) * 0.08, neck.y + 0.17, neck.z);
    this.head.rotation.z = -p.lean * 0.35 + p.nod;

    const [near, far] = this.arms;
    for (const arm of [near, far]) {
      const [hx, hy, hz] = arm === near ? [p.nx, p.ny, p.nz] : [p.fx, p.fy, p.fz];
      const shoulder = v[2].set(0, 0.43, arm.side * 0.19).applyMatrix4(this.torso.matrix);
      const hand = v[3].set(center.x + hx, center.y + hy, hz);
      const elbow = this.bend(shoulder, hand, UPPER, FORE, arm === near ? v[4].set(p.ex, p.ey, 0.45) : v[4].set(-0.12, -1, -0.4), new THREE.Vector3());
      this.span(arm.upper, shoulder, elbow);
      this.span(arm.fore, elbow, hand);
      arm.hand.position.copy(hand);
      if (this.gear === 'glove') arm.hand.rotation.z = Math.atan2(hand.y - elbow.y, hand.x - elbow.x);
    }
    if (this.tipLength) {
      const y = v[4].set(p.gx, p.gy, p.gz).normalize();
      const x = v[5].crossVectors(y, v[6].set(0, 0, 1)).normalize();
      const z = new THREE.Vector3().crossVectors(x, y);
      this.tool.position.copy(near.hand.position);
      this.tool.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    }

    for (const leg of this.legs) {
      const n = leg.side > 0;
      const turn = p.twist * 0.5, hip = v[2].set(p.hipX + Math.sin(turn) * leg.side * 0.095, hipY - 0.05, Math.cos(turn) * leg.side * 0.095); // 骨盆跟著轉
      const ankle = v[3].set(n ? p.ax : p.bx, 0.085 + (n ? p.ay : p.by), leg.side * 0.13);
      const knee = this.bend(hip, ankle, THIGH, SHIN, v[4].set(1, 0.1, leg.side * 0.25), new THREE.Vector3());
      this.span(leg.thigh, hip, knee);
      this.span(leg.shin, knee, ankle);
      leg.foot.position.copy(ankle);
      leg.foot.rotation.z = -Math.min(0.9, (n ? p.ay : p.by) * 4.5); // 腳跟離地,腳尖還踩著
    }
    this.root.updateMatrixWorld(true);
  }

  /** 球拍頭或拳頭在世界座標的位置,揮擊殘影用。 */
  tip(out, hand = 0) {
    if (this.tipLength) return this.tool.localToWorld(out.set(0, this.tipLength, 0));
    return this.arms[hand].hand.getWorldPosition(out);
  }
}

let strings = null;
function stringTexture() {
  if (strings) return strings;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.beginPath(); g.ellipse(64, 64, 62, 62, 0, 0, 7); g.clip();
  g.strokeStyle = 'rgba(255,255,255,.75)';
  g.lineWidth = 1.6;
  for (let i = 4; i < 128; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); }
  strings = new THREE.CanvasTexture(c);
  strings.anisotropy = 4;
  return strings;
}
