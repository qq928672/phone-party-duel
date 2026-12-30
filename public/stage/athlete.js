// 選手模型:全部用程式組出來,關節用 IK 計算,所以球拍和拳頭能準確對到擊球點。
// 座標以「面對的方向」為 +x、向上為 +y、靠近鏡頭為 +z;左右選手用鏡射處理。
import * as THREE from 'three';
import { pushOut, depth } from './solid.js';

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

  /** p 的欄位見 poses.js;env: { foe 對手, yields 要讓開的東西, table, net }。 */
  apply(p, env = {}) {
    this.root.position.set(p.x, p.y, p.z);
    this.root.rotation.y = this.slot ? -p.yaw : p.yaw;
    this.body.rotation.z = p.fall * 1.45;
    this.body.position.set(-0.25 * p.fall, 0.13 * p.fall, 0);

    // 腳跨太開時自動降低重心,腳底才不會離地
    let hipY = 0.9 - 0.26 * p.crouch;
    for (const [x, y, z] of [[p.ax, p.ay, p.az - 0.095], [p.bx, p.by, p.bz + 0.095]]) hipY = Math.min(hipY, 0.135 + y + Math.sqrt(Math.max(0.05, 0.7 - (x - p.hipX) ** 2 - z * z)));
    this.torso.position.set(p.hipX, hipY, 0);
    this.torso.rotation.set(0, p.twist, -p.lean, 'ZYX');
    this.torso.updateMatrix();
    const at = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(this.torso.matrix);
    const center = at(0, 0.46, 0), neck = at(0, 0.56, 0);
    this.head.position.set(neck.x + 0.03 + Math.sin(p.lean) * 0.08, neck.y + 0.17, neck.z);
    this.head.rotation.set(0, p.look, -p.lean * 0.35 + p.nod, 'ZYX');

    const own = [
      { a: at(0, 0.02, 0.06), b: at(0, 0.38, 0.06), r: 0.135 }, { a: at(0, 0.02, -0.06), b: at(0, 0.38, -0.06), r: 0.135 },
      { a: this.head.position.clone(), b: this.head.position.clone(), r: 0.155 },
    ];
    const legs = [];
    for (const leg of this.legs) {
      const n = leg.side > 0;
      const turn = p.twist * 0.5, hip = v[2].set(p.hipX + Math.sin(turn) * leg.side * 0.095, hipY - 0.05, Math.cos(turn) * leg.side * 0.095); // 骨盆跟著轉
      const ankle = v[3].set(n ? p.ax : p.bx, 0.085 + (n ? p.ay : p.by), n ? p.az : p.bz);
      const knee = this.bend(hip, ankle, THIGH, SHIN, v[4].set(1, 0.1, leg.side * 0.25), new THREE.Vector3());
      this.span(leg.thigh, hip, knee);
      this.span(leg.shin, knee, ankle);
      leg.foot.position.copy(ankle);
      leg.foot.rotation.z = -Math.min(0.9, (n ? p.ay : p.by) * 4.5); // 腳跟離地,腳尖還踩著
      legs.push({ a: hip.clone(), b: knee, r: 0.095 }, { a: knee, b: ankle.clone(), r: 0.058 });
    }

    const [near, far] = this.arms, glove = this.gear === 'glove', palm = glove ? 0.112 : 0.052;
    const foe = env.foe ? this.fromFoe(p, env.foe) : [], soft = env.yields ? this.fromFoe(p, env.yields) : [];
    const g = v[4].set(p.gx, p.gy, p.gz).normalize().clone();
    if (this.fp) g.set(g.x * 0.6, g.y + 0.35, g.z).normalize(); // 第一人稱:球拍立起來,看得到拍面
    const held = [];
    for (const arm of [near, far]) {
      const isNear = arm === near, side = arm.side;
      const [hx, hy, hz] = isNear ? [p.nx, p.ny, p.nz] : [p.fx, p.fy, p.fz];
      const shoulder = at(isNear ? p.sn * 0.5 : p.sf * 0.5, 0.43 + (isNear ? p.sn : p.sf), side * 0.19);
      const hand = new THREE.Vector3(center.x + hx, center.y + hy, hz);
      if (isNear && p.touch > 0.001 && env.ball) { // 觸球:拍面中心對準球
        const dir = this.slot ? -1 : 1;
        hand.lerp(v[6].set((env.ball.x - p.x) * dir, env.ball.y - p.y, -p.z).addScaledVector(g, -this.tipLength), p.touch);
      }
      if (this.fp && isNear) { hand.y -= Math.max(0, hand.y - 1.18) * 0.6 * (1 - p.touch); hand.z += 0.1 * (1 - p.touch); } // 收拍不擋住對手和球
      const reach = () => { const d = v[5].subVectors(hand, shoulder); if (d.length() > UPPER + FORE - 0.006) hand.copy(shoulder).addScaledVector(d.normalize(), UPPER + FORE - 0.006); };
      const walls = [...own, ...(glove ? [] : legs), ...held, ...soft];
      for (let i = 0; i < 3; i++) {
        reach();
        pushOut(hand, palm, walls, side, glove ? 0.012 : 0);
        if (isNear && this.tipLength) this.guide(hand, g, [...own, ...legs], p, env);
        this.retreat(hand, palm, foe);
      }
      arm.shoulder = shoulder;
      const pole = isNear ? new THREE.Vector3(p.ex, p.ey, 0.45) : new THREE.Vector3(-0.12, -1, -0.4);
      const elbow = this.fold(arm, shoulder, hand, pole, own);
      this.span(arm.upper, shoulder, elbow);
      this.span(arm.fore, elbow, hand);
      if (this.fp && isNear) { // 第一人稱:手臂從畫面右下角伸進來,不露出手肘
        const root = v[6].set(-0.1, 0.8, 0.66);
        this.span(arm.fore, root, hand);
        arm.fore.scale.set(0.8, root.distanceTo(hand) / FORE, 0.8);
      }
      arm.hand.position.copy(hand);
      arm.elbow = elbow;
      if (glove) arm.hand.rotation.z = Math.atan2(hand.y - elbow.y, hand.x - elbow.x);
      held.push({ a: elbow, b: hand.clone(), r: 0.045 }, { a: hand.clone(), b: hand.clone(), r: palm });
      if (isNear && this.tipLength) held.push({ a: hand.clone(), b: hand.clone().addScaledVector(g, this.tipLength), r: this.gear === 'paddle' ? 0.075 : 0.03 });
    }
    if (this.tipLength) {
      const y = g, x = v[5];
      if (this.gear === 'paddle') {
        const face = this.fp ? v[6].set(1, 0, -0.25) : v[6].set(p.px, p.py, p.pz);
        x.copy(face).addScaledVector(y, -face.dot(y));
      }
      else x.crossVectors(y, v[6].set(0, 0, 1));
      if (x.lengthSq() < 1e-4) x.set(y.y, -y.x, 0.01);
      x.normalize();
      const z = new THREE.Vector3().crossVectors(x, y);
      this.tool.position.copy(near.hand.position);
      this.tool.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    }
    this.grip = g;
    this.own = own;
    this.legSolids = legs;
    this.armSolids = held;
    this.root.updateMatrixWorld(true);
  }

  /** 對手的身體,換算成自己的座標(兩人面對面,x 相反)。 */
  fromFoe(p, solids) {
    const dir = this.slot ? -1 : 1;
    const map = ({ x, y, z }) => new THREE.Vector3((x - p.x) * dir, y - p.y, z - p.z);
    return solids.map((c) => ({ a: map(c.a), b: map(c.b), r: c.r }));
  }

  /** 第一人稱:只留自己的手臂、手和球拍。 */
  firstPerson(on) {
    if (this.fp === on) return;
    this.fp = on;
    this.arms[0].fore.scale.setScalar(1);
    for (const m of [this.torso, this.head, this.arms[0].upper, this.arms[1].upper, ...this.legs.flatMap((l) => [l.thigh, l.shin, l.foot])]) m.visible = !on;
  }

  /** 給對手用:body 身體、fists 手套與前臂,世界座標。 */
  solids(kind) {
    const dir = this.slot ? -1 : 1, o = this.root.position;
    const map = ({ x, y, z }) => new THREE.Vector3(x * dir + o.x, y + o.y, z + o.z);
    return (kind === 'fists' ? this.armSolids ?? [] : this.own ?? []).map((c) => ({ a: map(c.a), b: map(c.b), r: c.r }));
  }

  /** 拳頭碰到對手就停在表面:沿出拳方向退回來。 */
  retreat(hand, r, foe) {
    for (let i = 0; i < 50 && foe.some((c) => depth(hand, r, c) > 0.012); i++) hand.x -= 0.012;
  }

  /** 球拍:避開自己的頭、身體和腿,不切進球桌、球網、地板。 */
  guide(hand, g, solids, p, env) {
    const L = this.tipLength, paddle = this.gear === 'paddle', r = paddle ? 0.088 : 0.1, tip = v[7], was = new THREE.Vector3();
    tip.copy(hand).addScaledVector(g, L);
    pushOut(tip, r, solids, 1);
    g.subVectors(tip, hand).normalize();
    tip.copy(hand).addScaledVector(g, L); was.copy(tip);
    pushOut(tip, r, solids, 1);
    hand.add(tip.sub(was));
    if (!paddle) { // 拍桿中段也不能穿過身體
      tip.copy(hand).addScaledVector(g, L * 0.55); was.copy(tip);
      pushOut(tip, 0.02, solids, 1);
      hand.add(tip.sub(was));
    }
    const dir = this.slot ? -1 : 1, out = this.slot ? 1 : -1;
    const clear = (y, half, reachX) => { // 進到桌面範圍:抬高或退後,選移動少的
      const inside = half - (p.x + dir * reachX) * out;
      if (inside <= 0 || y <= 0) return;
      if (inside < y) hand.x -= inside; else hand.y += y;
    };
    if (env.table) {
      const { half, h } = env.table;
      clear(h + 0.06 - hand.y, half + 0.06, hand.x);
      clear(h + 0.105 - (hand.y + g.y * L), half + 0.1, hand.x + g.x * L);
    }
    if (env.net) {
      const tx = hand.x + g.x * L, over = 0.09 - (p.x + dir * tx) * out; // 球拍不過網
      if (over > 0 && p.y + hand.y + g.y * L - r < env.net + 0.05) {
        g.x = Math.max(-0.95, g.x - over / L);
        g.y = Math.sign(g.y || 1) * Math.sqrt(Math.max(0, 1 - Math.min(1, g.x * g.x + g.z * g.z)));
        g.normalize();
        const left = 0.09 - (p.x + dir * (hand.x + g.x * L)) * out;
        if (left > 0) hand.x -= left;
      }
      const low = 0.14 - (p.y + hand.y + g.y * L);
      if (low > 0) { g.y = Math.min(1, g.y + low / L); g.normalize(); if (0.14 > p.y + hand.y + g.y * L) hand.y = 0.14 - p.y - g.y * L; }
    }
  }

  /** 手肘彎向哪邊:繞著肩與手的連線找一個不會插進身體的角度。 */
  fold(arm, shoulder, hand, pole, own) {
    const axis = new THREE.Vector3().subVectors(hand, shoulder).normalize(), mid = v[7], pick = new THREE.Vector3(), elbow = new THREE.Vector3();
    const cost = (roll) => {
      this.bend(shoulder, hand, UPPER, FORE, pick.copy(pole).applyAxisAngle(axis, roll), elbow);
      let deep = 0;
      for (const c of own) {
        deep = Math.max(deep, depth(elbow, 0.045, c), depth(mid.copy(elbow).lerp(hand, 0.5), 0.04, c), depth(mid.copy(elbow).lerp(shoulder, 0.35), 0.045, c));
      }
      return deep;
    };
    let best = 0, low = Infinity;
    for (let i = 0; i <= 16; i++) {
      const roll = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.24, c = cost(roll) * 60 + Math.abs(roll) * 0.4 + Math.abs(roll - (arm.roll ?? 0)) * 0.15;
      if (c < low) { low = c; best = roll; }
    }
    arm.roll = (arm.roll ?? 0) + (best - (arm.roll ?? 0)) * 0.6; // 慢慢轉過去才不會抖
    cost(arm.roll);
    return elbow.clone();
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
