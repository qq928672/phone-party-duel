// 飛鏢的第一人稱分割畫面:左右各一台飛鏢機、一支鏡頭、一隻拿鏢的手。
import * as THREE from 'three';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { TEAM } from './athlete.js';
import { BOARD, PLAY, STEADY } from '../games/darts.js';

export const laneX = (slot) => (slot ? 4 : -4);
const FOV = 48, K = BOARD.r * PLAY, V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

/** 同一個場景畫兩次,各占半邊;views 為 null 時就是一般的全畫面。 */
export class SplitPass extends RenderPass {
  views = null;
  render(renderer, write, read, ...rest) {
    if (!this.views) return super.render(renderer, write, read, ...rest);
    const auto = renderer.shadowMap.autoUpdate;
    renderer.setRenderTarget(read);
    renderer.clear();
    this.views.forEach(({ camera, x, w }, i) => {
      const k = read.width / this.width;
      read.viewport.set(x * k, 0, w * k, read.height);
      read.scissor.copy(read.viewport);
      read.scissorTest = true;
      renderer.setRenderTarget(read);
      renderer.shadowMap.autoUpdate = auto && i === 0; // 影子兩邊共用,算一次就好
      renderer.render(this.scene, camera);
    });
    renderer.shadowMap.autoUpdate = auto;
    read.viewport.set(0, 0, read.width, read.height);
    read.scissor.copy(read.viewport);
    read.scissorTest = false;
  }
}

function makeDart(team) { // 鏢尖在原點,鏢身往 +z
  const steel = new THREE.MeshStandardMaterial({ color: 0xa4aab5, metalness: 0.55, roughness: 0.45 }), black = new THREE.MeshStandardMaterial({ color: 0x17181d, roughness: 0.4 });
  const fin = new THREE.MeshStandardMaterial({ color: team.main, emissive: team.main, emissiveIntensity: 0.45, side: THREE.DoubleSide, roughness: 0.45 });
  const g = new THREE.Group();
  const part = (r0, r1, len, z, m) => { const geo = new THREE.CylinderGeometry(r1, r0, len, 16); geo.rotateX(Math.PI / 2); const x = new THREE.Mesh(geo, m); x.position.z = z + len / 2; x.castShadow = true; g.add(x); };
  part(0.007, 0.002, 0.05, 0, steel); part(0.016, 0.014, 0.1, 0.05, steel); part(0.006, 0.008, 0.09, 0.15, black);
  for (let i = 0; i < 5; i++) part(0.0168, 0.0168, 0.004, 0.066 + i * 0.016, black); // 握紋
  const shape = new THREE.Shape([[0, 0], [0.045, 0.03], [0.05, 0.1], [0, 0.11]].map(([a, b]) => new THREE.Vector2(a, b)));
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.ShapeGeometry(shape), fin), h = new THREE.Group();
    f.rotation.x = Math.PI / 2; f.position.z = 0.17; f.castShadow = true;
    h.add(f); h.rotation.z = (i * Math.PI) / 2 + 0.78; g.add(h);
  }
  return g;
}

/** 右手捏著鏢,捏點在原點,鏢朝 -z。 */
function makeHand(team) {
  const g = new THREE.Group(), skin = new THREE.MeshStandardMaterial({ color: new THREE.Color(team.skin).multiplyScalar(0.62), roughness: 0.7 }), cloth = new THREE.MeshStandardMaterial({ color: team.main, roughness: 0.75 }), white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.8 });
  const bone = (a, b, r0, r1, m = skin) => {
    const d = b.clone().sub(a), x = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 18), m);
    x.position.copy(a).addScaledVector(d, 0.5); x.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); g.add(x);
  };
  const ball = (p, r, s = [1, 1, 1], m = skin) => { const x = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), m); x.position.copy(p); x.scale.set(...s); g.add(x); };
  const finger = (r, ...pts) => pts.forEach((p, i) => { ball(p, r * (1 - i * 0.06)); if (i) bone(pts[i - 1], p, r * (1.06 - i * 0.06), r * (1 - i * 0.06)); });
  finger(0.0145, V(-0.03, -0.075, 0.085), V(-0.036, -0.035, 0.045), V(-0.018, -0.006, 0.004)); // 拇指
  finger(0.0128, V(0.018, -0.03, 0.095), V(0.034, 0.034, 0.05), V(0.012, 0.018, -0.006)); // 食指
  finger(0.013, V(0.04, -0.04, 0.09), V(0.062, 0.018, 0.035), V(0.02, -0.004, -0.022)); // 中指
  finger(0.0122, V(0.058, -0.055, 0.085), V(0.082, -0.01, 0.03), V(0.05, -0.03, -0.012));
  finger(0.0108, V(0.07, -0.075, 0.08), V(0.092, -0.04, 0.035), V(0.066, -0.058, 0));
  ball(V(0.02, -0.066, 0.1), 0.05, [0.98, 1, 0.72]);
  const wrist = V(0.028, -0.115, 0.125), mid = V(0.075, -0.24, 0.215), elbow = V(0.15, -0.44, 0.36);
  bone(V(0.022, -0.085, 0.108), wrist, 0.036, 0.031); bone(wrist, mid, 0.031, 0.042); bone(mid, elbow, 0.042, 0.054);
  bone(wrist.clone().lerp(mid, 0.12), wrist.clone().lerp(mid, 0.42), 0.0365, 0.0385, white); // 護腕
  const cuff = mid.clone().lerp(elbow, 0.7);
  ball(cuff, 0.06, [1, 1, 1], cloth);
  bone(cuff, elbow.clone().add(V(0.05, -0.13, 0.1)), 0.06, 0.08, cloth);
  g.dart = makeDart(team);
  g.dart.position.z = -0.1;
  g.add(g.dart);
  return g;
}

export class Lanes {
  constructor(scene) {
    this.root = new THREE.Group();
    scene.add(this.root);
    this.lanes = [0, 1].map((slot) => {
      const team = TEAM[slot], camera = new THREE.PerspectiveCamera(FOV, 1, 0.08, 40), hand = makeHand(team);
      camera.add(hand);
      const stuck = [0, 1, 2].map(() => makeDart(team)), flying = makeDart(team);
      for (const d of [...stuck, flying]) { d.scale.setScalar(1.15); d.visible = false; this.root.add(d); }
      this.root.add(camera);
      return { camera, hand, stuck, flying, kick: 0, shake: 0, pose: null, look: { x: 0, y: 0, zoom: 1 }, from: V(0, 0, 0) };
    });
    const line = (r, w) => new THREE.Mesh(new THREE.RingGeometry(r - w, r, 64), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.ring = line(1, 0.09);
    this.dot = line(0.02, 0.02);
    this.sight = new THREE.Group();
    this.sight.add(this.ring, this.dot);
    this.sight.renderOrder = 8;
    this.root.add(this.sight);
    this.root.visible = false;
  }

  reset() { for (const l of this.lanes) { l.kick = l.shake = 0; l.pose = null; } }
  hit(slot, power) { this.lanes[slot].kick = power; this.lanes[slot].shake = power * 0.8; }

  /** 回傳飛行中的鏢的位置(畫軌跡用),沒有就是 null。 */
  update(game, dt, time, area, H, calm, solo = null) { // solo: 手機只看一邊
    const { turn, state } = game, half = solo === null ? area.w / 2 : area.w, views = [];
    let flight = null;
    this.sight.visible = state === 'aim';
    this.lanes.forEach((l, slot) => {
      const X = laneX(slot), mine = slot === turn && game.winner === null, p = game.players[slot], aiming = mine && state === 'aim', at = aiming ? game.aim() : null;
      // 靶上的鏢:自己最近一輪的三鏢會留著,換自己投時才拔掉
      const darts = game.log[slot].at(-1) ?? [];
      l.stuck.forEach((d, i) => {
        d.visible = i < darts.length;
        if (d.visible) { d.position.set(X + darts[i].x * K, BOARD.y + darts[i].y * K, 0.016); d.rotation.set(-0.3 + darts[i].y * 0.1, 0.2 + darts[i].x * 0.12, 0); }
      });

      // 手:等待時放下,輪到時舉起,投出時手腕往前甩
      const idle = { x: 0.24, y: -0.7, z: -0.9, rx: 0.5, ry: 0.1 };
      let goal = idle, speed = 7;
      if (aiming) {
        goal = p.holding ? { x: 0.15 + at.x * 0.05, y: -0.2 + at.y * 0.05, z: -0.82, rx: 0.2, ry: 0.3 } : { x: 0.19, y: -0.29, z: -0.92, rx: 0.1, ry: 0.28 };
        speed = p.holding ? 16 : 9;
      }
      if (p.thrown < 0.16) { goal = { x: 0.13, y: -0.17, z: -1.2, rx: -0.6, ry: 0.15 }; speed = 34; }
      else if (p.thrown < 0.5) { goal = { x: 0.2, y: -0.34, z: -1.1, rx: -0.4, ry: 0.15 }; speed = 7; }
      l.pose ??= { ...idle };
      const k = 1 - Math.exp(-speed * dt);
      for (const key in goal) l.pose[key] += (goal[key] - l.pose[key]) * k;
      l.hand.position.set(l.pose.x * Math.min(1.25, half / H / 0.85), // 視窗窄時往中間靠
         l.pose.y + Math.sin(time * 1.7 + slot) * 0.003, l.pose.z);
      l.hand.rotation.set(l.pose.rx, l.pose.ry, 0);
      l.hand.dart.visible = aiming && p.thrown > 0.5;

      // 鏡頭:瞄準時稍微湊近,命中時震一下
      l.kick *= Math.exp(-6 * dt); l.shake *= Math.exp(-9 * dt);
      const zoom = aiming && p.holding ? 0.9 : 1, ease = 1 - Math.exp(-5 * dt), L = l.look;
      L.x += ((at?.x ?? 0) * 0.09 - L.x) * ease; L.y += ((at?.y ?? 0) * 0.09 - L.y) * ease; L.zoom += (zoom - L.zoom) * ease;
      const c = l.camera, scale = Math.min((half * 0.95) / 2, area.h / 2.02), amp = calm ? 0 : l.shake * 0.03;
      const dist = (H / scale / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2))) * L.zoom * (1 - (calm ? 0 : l.kick) * 0.09);
      const jx = Math.sin(time * 97) * amp, jy = Math.cos(time * 83) * amp;
      c.position.set(X + L.x + jx, BOARD.y + L.y + 0.1 + jy + Math.sin(time * 1.1 + slot * 2) * 0.005, dist);
      c.lookAt(X + L.x + jx * 0.6, BOARD.y + L.y + jy * 0.6, 0);
      c.aspect = half / H;
      c.setViewOffset(half, H, 0, H / 2 - (area.y + area.h / 2), half, H);
      c.updateMatrixWorld(true);
      if (solo === null || solo === slot) views.push({ camera: c, x: area.x + half * slot + (slot ? 2 : 0), w: half - 2 });

      if (aiming) {
        this.sight.position.set(X + at.x * K, BOARD.y + at.y * K, 0.08);
        this.ring.scale.setScalar((at.spread - STEADY * 0.45) * K);
        this.ring.material.color.set(at.spread < STEADY + 0.025 ? '#ffffff' : TEAM[slot].css); // 變白 = 最穩,可以放了
        this.dot.scale.setScalar(1.3);
      }
      l.flying.visible = mine && state === 'fly';
      if (l.flying.visible) {
        const { x, y, t } = game.flying, to = V(X + x * K, BOARD.y + y * K, 0.016);
        if (!l.air) { l.air = true; l.from.copy(l.hand.getWorldPosition(V(0, 0, 0))); }
        const where = (u) => l.from.clone().lerp(to, u).add(V(0, Math.sin(u * Math.PI) * 0.1, 0));
        flight = where(t);
        l.flying.position.copy(flight);
        l.flying.lookAt(where(t - 0.06));
        l.flying.rotateZ(time * 14);
      } else l.air = false;
    });
    this.views = views;
    return flight;
  }
}
