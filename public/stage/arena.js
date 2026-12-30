// 球館:看台觀眾、LED 看板、聚光燈與三種場地。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TABLE } from '../games/pingpong.js';
import { BOARD, PLAY, RINGS, SECTORS } from '../games/darts.js';
import { COURT } from '../games/badminton.js';

export const LOOK = {
  pingpong: { name: '桌球', fog: 0x06201f, accent: 0x2fe0c0, css: '#0b3a37' },
  badminton: { name: '羽球', fog: 0x1c1506, accent: 0xffc62e, css: '#4a3606' },
  boxing: { name: '拳擊', fog: 0x130c26, accent: 0xa47bff, css: '#2c1d58' },
  darts: { name: '飛鏢', fog: 0x0b1507, accent: 0xb4f04a, css: '#24380c' },
};
const std = (color, roughness = 0.6, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

function mesh(parent, geo, material, x = 0, y = 0, z = 0, cast = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
const box = (w, h, d, r = 0) => (r ? new RoundedBoxGeometry(w, h, d, 4, r) : new THREE.BoxGeometry(w, h, d));

function canvasTexture(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const FONT = '900 %px "Microsoft JhengHei UI", "PingFang TC", "Noto Sans TC", sans-serif';

/** 網子:有透明洞的網格貼圖。 */
function netTexture(rx, ry) {
  const t = canvasTexture(64, 64, (g) => {
    g.strokeStyle = 'rgba(245,245,240,.95)';
    g.lineWidth = 7;
    g.strokeRect(0, 0, 64, 64);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
}

function pingpongSet(wood, rubber = {}) {
  const g = new THREE.Group();
  mesh(g, new THREE.PlaneGeometry(60, 40), wood).rotation.x = -Math.PI / 2;
  const mat = mesh(g, box(8.4, 0.02, 5.2, 0.01), std(0x0f6d63, 0.9, rubber), 0, 0.01, 0, false);
  mat.receiveShadow = true;
  for (const [w, d, x, z] of [[8, 0.05, 0, 2.4], [8, 0.05, 0, -2.4], [0.05, 4.85, 4, 0], [0.05, 4.85, -4, 0]]) mesh(g, box(w, 0.004, d), std(0xffffff, 0.7), x, 0.022, z, false);

  const { half, h, net } = TABLE, depth = 1.525;
  mesh(g, box(half * 2, 0.045, depth, 0.008), std(0x0b2f4d, 0.32), 0, h - 0.0235, 0);
  const line = std(0xffffff, 0.5);
  for (const z of [1, -1]) mesh(g, box(half * 2, 0.003, 0.022), line, 0, h, z * (depth / 2 - 0.011), false);
  for (const x of [1, -1]) mesh(g, box(0.022, 0.003, depth), line, x * (half - 0.011), h, 0, false);
  mesh(g, box(half * 2, 0.003, 0.008), line, 0, h, 0, false);
  mesh(g, box(half * 2 - 0.1, 0.06, depth - 0.14), std(0x15171c, 0.5), 0, h - 0.075, 0);
  const steel = std(0xc9ced6, 0.3, { metalness: 0.8 });
  for (const x of [-0.92, 0.92]) {
    for (const z of [-0.55, 0.55]) {
      mesh(g, box(0.055, 0.66, 0.055, 0.01), steel, x, 0.36, z);
      mesh(g, new THREE.SphereGeometry(0.045, 14, 10), std(0x101114, 0.6), x, 0.05, z);
    }
    mesh(g, box(0.04, 0.04, 1.1), steel, x, 0.22, 0);
  }
  const cloth = new THREE.MeshStandardMaterial({ map: netTexture(60, 6), transparent: true, side: THREE.DoubleSide, roughness: 0.9 });
  const n = mesh(g, new THREE.PlaneGeometry(depth + 0.3, net), cloth, 0, h + net / 2, 0, false);
  n.rotation.y = Math.PI / 2;
  mesh(g, box(0.012, 0.014, depth + 0.3), std(0xffffff, 0.6), 0, h + net, 0);
  for (const z of [1, -1]) mesh(g, box(0.03, net + 0.05, 0.03, 0.006), std(0x15171c, 0.4), 0, h + net / 2 - 0.02, z * (depth / 2 + 0.14));
  // 擋板
  for (let i = -3; i <= 3; i++) mesh(g, box(1.36, 0.62, 0.05, 0.02), std(i % 2 ? 0x0e4f49 : 0x12645b, 0.6), i * 1.4, 0.32, -3.1);
  return g;
}

function badmintonSet(wood, rubber = {}) {
  const g = new THREE.Group();
  mesh(g, new THREE.PlaneGeometry(60, 40), wood).rotation.x = -Math.PI / 2;
  const { half, net } = COURT;
  mesh(g, box(half * 2 + 2.6, 0.02, 7.4, 0.01), std(0x0d5a41, 0.9, rubber), 0, 0.01, 0, false);
  mesh(g, box(half * 2, 0.004, 5.2), std(0x17875f, 0.85, rubber), 0, 0.022, 0, false);
  const line = std(0xffffff, 0.6);
  for (const z of [2.6, 2.2, -2.2, -2.6]) mesh(g, box(half * 2, 0.004, 0.05), line, 0, 0.026, z, false);
  for (const x of [half, half - 0.6, 1.5]) for (const s of [1, -1]) mesh(g, box(0.05, 0.004, 5.2), line, x * s, 0.026, 0, false);
  for (const s of [1, -1]) mesh(g, box(half - 1.5, 0.004, 0.05), line, s * (1.5 + (half - 1.5) / 2), 0.026, 0, false);
  const cloth = new THREE.MeshStandardMaterial({ map: netTexture(75, 11), transparent: true, side: THREE.DoubleSide, roughness: 0.9 });
  mesh(g, new THREE.PlaneGeometry(5.4, 0.76), cloth, 0, net - 0.4, 0, false).rotation.y = Math.PI / 2;
  mesh(g, box(0.03, 0.075, 5.4), std(0xffffff, 0.7), 0, net - 0.03, 0);
  for (const z of [2.72, -2.72]) {
    mesh(g, new THREE.CylinderGeometry(0.032, 0.032, net, 16), std(0xffc62e, 0.35, { metalness: 0.3 }), 0, net / 2, z);
    mesh(g, box(0.5, 0.09, 0.34, 0.03), std(0x15171c, 0.5), 0, 0.06, z);
  }
  return g;
}

function boxingSet(weave) {
  const g = new THREE.Group();
  const size = 5.6, z0 = -0.5;
  const floor = canvasTexture(1024, 1024, (c, w) => {
    c.fillStyle = '#aba5c6'; c.fillRect(0, 0, w, w);
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(60,50,110,${Math.random() * 0.05})`; c.fillRect(Math.random() * w, Math.random() * w, 3, 3); }
    c.strokeStyle = '#4b3a94'; c.lineWidth = 16;
    c.beginPath(); c.arc(w / 2, w / 2, 250, 0, 7); c.stroke();
    c.fillStyle = '#4b3a94'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = FONT.replace('%', 150); c.fillText('單挑場', w / 2, w / 2 + 6);
    c.lineWidth = 30; c.strokeRect(15, 15, w - 30, w - 30);
  });
  mesh(g, box(size + 0.9, 0.12, size + 0.9, 0.03), std(0x1a1430, 0.7), 0, -0.065, z0);
  const top = mesh(g, new THREE.PlaneGeometry(size + 0.7, size + 0.7), std(0xffffff, 0.85, { map: floor, normalMap: weave ?? null }), 0, 0.001, z0, false);
  top.rotation.x = -Math.PI / 2;
  mesh(g, box(size + 0.86, 0.95, size + 0.86), std(0x2a1f55, 0.8), 0, -0.6, z0);
  const h = size / 2, posts = [[-h, z0 - h, 0xe23a24], [h, z0 - h, 0x2450d8], [-h, z0 + h, 0xe23a24], [h, z0 + h, 0x2450d8]];
  for (const [x, z, color] of posts) {
    if (z > 0) continue; // 靠鏡頭這側不擺,免得擋到選手
    mesh(g, new THREE.CylinderGeometry(0.055, 0.055, 1.5, 18), std(0xc9ced6, 0.3, { metalness: 0.8 }), x, 0.72, z);
    mesh(g, box(0.2, 1.1, 0.2, 0.07), std(color, 0.45), x - Math.sign(x) * 0.11, 0.82, z + 0.11);
  }
  const rope = (a, b, color) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const m = mesh(g, new THREE.CylinderGeometry(0.021, 0.021, d.length(), 12), std(color, 0.5), ...a.clone().add(b).multiplyScalar(0.5));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  };
  [[0.42, 0xffffff], [0.78, 0xe9e6f5], [1.14, 0xffffff]].forEach(([y, color]) => {
    const p = (x, z) => new THREE.Vector3(x, y, z);
    rope(p(-h, z0 - h), p(h, z0 - h), color);
    rope(p(-h, z0 - h), p(-h, z0 + h * 0.4), 0xe23a24);
    rope(p(h, z0 - h), p(h, z0 + h * 0.4), 0x2450d8);
  });
  const ground = mesh(g, new THREE.PlaneGeometry(60, 40), std(0x120d22, 0.35), 0, -1.06, 0, false);
  ground.rotation.x = -Math.PI / 2;
  return g;
}

function boardTexture() {
  return canvasTexture(1400, 1400, (c, w) => {
    const o = w / 2, R = o * PLAY, step = Math.PI / 10;
    c.fillStyle = '#0c0d10'; c.beginPath(); c.arc(o, o, o, 0, 7); c.fill();
    const ring = (r0, r1, i, color) => {
      const a = -Math.PI / 2 + (i - 0.5) * step;
      c.beginPath(); c.arc(o, o, r1 * R, a, a + step); c.arc(o, o, r0 * R, a + step, a, true); c.closePath();
      c.fillStyle = color; c.fill();
    };
    SECTORS.forEach((n, i) => {
      const plain = i % 2 ? '#e8ebf2' : '#15171f', hot = i % 2 ? '#1f5bff' : '#f0322b';
      ring(RINGS.outer, RINGS.tripleIn, i, plain); ring(RINGS.tripleIn, RINGS.tripleOut, i, hot);
      ring(RINGS.tripleOut, RINGS.doubleIn, i, plain); ring(RINGS.doubleIn, RINGS.double, i, hot);
    });
    c.save(); // 電子靶的塑膠蜂巢孔
    c.beginPath(); c.arc(o, o, R, 0, 7); c.clip();
    for (let y = o - R, row = 0; y < o + R; y += 9, row++) for (let x = o - R + (row % 2) * 5.2; x < o + R; x += 10.4) { c.fillStyle = 'rgba(0,0,0,.34)'; c.beginPath(); c.arc(x, y, 2.7, 0, 7); c.fill(); }
    c.restore();
    for (const [r, color] of [[RINGS.outer, '#f0322b'], [RINGS.bull, '#15171f']]) { c.beginPath(); c.arc(o, o, r * R, 0, 7); c.fillStyle = color; c.fill(); }
    c.strokeStyle = '#05060a'; c.lineWidth = 6; // 分隔片
    for (const r of [RINGS.bull, RINGS.outer, RINGS.tripleIn, RINGS.tripleOut, RINGS.doubleIn, RINGS.double]) { c.beginPath(); c.arc(o, o, r * R, 0, 7); c.stroke(); }
    c.fillStyle = '#f3f3ee'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 92px Bahnschrift, "Arial Narrow", sans-serif';
    SECTORS.forEach((n, i) => {
      const a = -Math.PI / 2 + i * step, e = a - step / 2;
      c.beginPath(); c.moveTo(o + Math.cos(e) * RINGS.outer * R, o + Math.sin(e) * RINGS.outer * R); c.lineTo(o + Math.cos(e) * R, o + Math.sin(e) * R); c.stroke();
      c.fillText(String(n), o + Math.cos(a) * R * 1.135, o + Math.sin(a) * R * 1.135 + 4);
    });
  });
}

/** 飛鏢吧:木牆前兩台一模一樣的機台,左右各一。 */
function dartsSet(wood) {
  const g = new THREE.Group();
  mesh(g, new THREE.PlaneGeometry(40, 20), new THREE.MeshLambertMaterial({ color: 0xa88a6a, map: wood.map })).rotation.x = -Math.PI / 2;
  const wall = new THREE.MeshLambertMaterial({ color: 0x4d4136, map: wood.map });
  mesh(g, new THREE.PlaneGeometry(40, 12), wall, 0, 6, -0.6);
  g.lanes = [-4, 4].map((x) => { const m = dartMachine(); m.position.x = x; g.add(m); return m.userData; });
  return g;
}

function dartMachine() {
  const g = new THREE.Group(), y = BOARD.y, R = BOARD.r;
  // 機台:機身、靶框、上方燈箱、下方投幣面板
  mesh(g, box(2.3, 3.0, 0.5, 0.09), new THREE.MeshLambertMaterial({ color: 0x1d2029 }), 0, 1.5, -0.3);
  mesh(g, box(2.08, 0.34, 0.08, 0.04), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xb4f04a).multiplyScalar(0.5) }), 0, 2.75, -0.04, false);
  mesh(g, box(2.02, 0.26, 0.08, 0.03), std(0x0b0d12, 0.4), 0, 2.75, -0.02, false);
  const sign = canvasTexture(1024, 130, (c, w, h) => {
    c.fillStyle = '#0b0d12'; c.fillRect(0, 0, w, h);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 96px Bahnschrift, "Arial Narrow", sans-serif'; c.fillStyle = '#c8ff5e'; c.fillText('COUNT-UP', w / 2, h / 2 + 5);
  });
  mesh(g, new THREE.PlaneGeometry(1.9, 0.24), new THREE.MeshBasicMaterial({ map: sign }), 0, 2.75, 0.025, false);
  mesh(g, box(1.5, 0.34, 0.1, 0.05), std(0x1c2029, 0.4), 0, 0.33, -0.04);
  const led = (color, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });
  for (const x of [-1.13, 1.13]) mesh(g, box(0.05, 2.8, 0.07, 0.02), led(0xb4f04a, 1.3), x, 1.48, -0.05, false);
  const rim = new THREE.CylinderGeometry(R + 0.09, R + 0.09, 0.1, 80);
  rim.rotateX(Math.PI / 2);
  mesh(g, rim, new THREE.MeshLambertMaterial({ color: 0x101218 }), 0, y, -0.035);
  const map = boardTexture();
  mesh(g, new THREE.CircleGeometry(R, 96), new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.5 }), 0, y, 0.017, false);
  // LED 環:輪到誰就亮誰的顏色,中大分會跑馬燈
  const N = 72, ring = new THREE.InstancedMesh(new THREE.SphereGeometry(0.017, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), N), m = new THREE.Matrix4();
  for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2; ring.setMatrixAt(i, m.makeTranslation(Math.sin(t) * (R + 0.05), y + Math.cos(t) * (R + 0.05), 0.02)); ring.setColorAt(i, new THREE.Color(1, 1, 1)); }
  ring.frustumCulled = false;
  g.add(ring);
  const cell = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  cell.position.set(0, y, 0.022);
  cell.visible = false;
  g.add(cell);
  g.userData = { ring, cell, lit: 9, party: 9 };
  return g;
}

export class Arena {
  constructor(scene, textures, models, lite = false) {
    this.lite = lite;
    this.scene = scene;
    this.models = models;
    this.hype = { value: 0 };
    this.time = { value: 0 };
    const wood = std(0xd9b48a, 1, { map: textures.diff, normalMap: textures.nor, roughnessMap: textures.rough });
    wood.roughness = 0.62;
    this.sets = { pingpong: pingpongSet(wood, textures.mat), badminton: badmintonSet(wood, textures.mat), boxing: boxingSet(textures.canvas), darts: dartsSet(wood) };
    for (const s of Object.values(this.sets)) { s.visible = false; scene.add(s); }

    this.back = new THREE.Group();
    scene.add(this.back);
    this.stands();
    this.lights();
    this.boards();
  }

  stands() {
    const step = std(0x1b1d26, 0.85), [rows, cols] = this.lite ? [8, 40] : [11, 58], count = rows * cols;
    for (let r = 0; r < rows; r++) mesh(this.back, box(44, 0.62, 1.02), step, 0, 0.55 + r * 0.58, -7.4 - r * 1, false);
    // 觀眾:三種姿勢各一個 InstancedMesh,跳動與膚色、髮色都在著色器裡算,幾百人也不吃效能
    const people = std(0xffffff, 0.88);
    people.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.time;
      sh.uniforms.uHype = this.hype;
      sh.vertexShader = `uniform float uTime, uHype; attribute float part; attribute vec3 skin, hair; varying vec3 vTone;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
        vTone = part < .5 ? instanceColor : part < 1.5 ? skin : hair;
        float ph = instanceMatrix[3].x * 7.13 + instanceMatrix[3].z * 3.7, pace = 3.2 + fract(ph) * 2.;
        float up = smoothstep(-.1, .7, transformed.y);
        transformed.y += abs(sin(uTime * pace + ph)) * (.02 + uHype * .3);
        transformed.x += sin(uTime * 1.3 + ph) * .035 * up + sin(uTime * pace + ph) * .05 * uHype * up;
        transformed.z += sin(uTime * .9 + ph * 2.) * .02 * up;`);
      sh.fragmentShader = `varying vec3 vTone;\n${sh.fragmentShader}`.replace('#include <color_fragment>', 'diffuseColor.rgb *= vTone;');
    };
    const crowd = ['fanSit', 'fanClap', 'fanUp'].map((n) => {
      const geo = this.models[n].clone(), tint = () => new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
      geo.setAttribute('skin', tint()).setAttribute('hair', tint());
      const o = new THREE.InstancedMesh(geo, people, count);
      o.setColorAt(0, new THREE.Color());
      o.count = 0;
      o.frustumCulled = false;
      return o;
    });
    const c = new THREE.Color(), at = new THREE.Object3D();
    const neutral = [0x3a4056, 0x565b6e, 0x262b3b, 0x6d6960, 0x4a3a50, 0x2f484a, 0x8a8577, 0x1d2027], skin = [0xb98a6a, 0x9c6c49, 0x744d32, 0xc79d82], hair = [0x15120f, 0x2b1c13, 0x4a3018, 0x0c0d10];
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    for (let i = 0; i < count; i++) {
      if (Math.random() < 0.05) continue; // 留幾個空位
      const r = Math.floor(i / cols), x = ((i % cols) - cols / 2 + 0.5) * 0.7 + (Math.random() - 0.5) * 0.18 + (r % 2) * 0.3, roll = Math.random();
      const o = crowd[roll < 0.5 ? 0 : roll < 0.8 ? 1 : 2], k = o.count++;
      at.position.set(x, 1.16 + r * 0.58 + Math.random() * 0.08, -7.4 - r);
      at.rotation.set(0, -x * 0.035 + (Math.random() - 0.5) * 0.5, 0);
      at.scale.setScalar(0.94 + Math.random() * 0.14);
      at.updateMatrix();
      o.setMatrixAt(k, at.matrix);
      const fan = Math.random() < 0.4; // 左邊紅隊球迷,右邊藍隊
      o.setColorAt(k, c.setHex(fan ? (x < 0 ? 0x96281a : 0x213f9a) : pick(neutral)).multiplyScalar(0.42));
      c.setHex(pick(skin)).multiplyScalar(0.38).toArray(o.geometry.attributes.skin.array, k * 3);
      c.setHex(pick(hair)).toArray(o.geometry.attributes.hair.array, k * 3);
    }
    this.back.add(...crowd);
  }

  lights() {
    const { scene } = this;
    scene.add(new THREE.HemisphereLight(0xbfd0ff, 0x2a2018, 0.3));
    const key = new THREE.DirectionalLight(0xfff0dc, 2.15);
    key.position.set(1.5, 9, 5.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1536, 1536);
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 6, bottom: -4, near: 1, far: 22 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 5;
    scene.add(key);
    this.key = key;
    // 兩側補上隊伍顏色的輪廓光
    const red = new THREE.DirectionalLight(0xff5a3c, 2.4), blue = new THREE.DirectionalLight(0x4d7dff, 3);
    red.position.set(-7, 3.5, -4.5);
    blue.position.set(7, 3.5, -4.5);
    scene.add(red, blue);
    this.rims = [red, blue];

    // 燈架、聚光燈、喇叭(Lowpoly Concert Props)與光束
    const kit = std(0xffffff, 0.45, { metalness: 0.35 });
    this.glow = { value: new THREE.Color() };
    kit.onBeforeCompile = (sh) => {
      sh.uniforms.uGlow = this.glow;
      sh.vertexShader = `attribute float part; varying float vPart;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part;');
      sh.fragmentShader = `uniform vec3 uGlow; varying float vPart;\n${sh.fragmentShader}`
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= vPart < .5 ? vec3(.035,.037,.045) : vPart < 1.5 ? vec3(.42,.44,.5) : vec3(.2);')
        .replace('#include <emissivemap_fragment>', 'if (vPart > 2.5) totalEmissiveRadiance += uGlow;');
    };
    const { truss: frame, spot, panel, speaker } = this.models, prop = (geo, list) => {
      const o = new THREE.InstancedMesh(geo, kit, list.length), d = new THREE.Object3D();
      list.forEach(([x, y, z, ry = 0, rx = 0, s = 1], i) => { d.position.set(x, y, z); d.rotation.set(rx, ry, 0, 'YXZ'); d.scale.setScalar(s); d.updateMatrix(); o.setMatrixAt(i, d.matrix); });
      o.frustumCulled = false;
      this.back.add(o);
      return o;
    };
    const rig = mesh(this.back, frame, kit, 0, 0, -0.9, false);
    rig.scale.set(0.66, 0.56, 0.47); // 四根柱子立在場地四角,橫樑架在上空
    prop(speaker, [[-9.1, 0, -5.7, 0.35], [9.1, 0, -5.7, -0.35]]);
    prop(panel, [-7.2, -3.6, 0, 3.6, 7.2].map((x) => [x, 7.75, -5.55, 0, 0.55, 1.1]));
    this.beam = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { color: { value: new THREE.Color() }, power: { value: 0.16 } },
      vertexShader: 'varying float h; varying vec3 n, e; void main(){ h = uv.y; vec4 p = modelViewMatrix * vec4(position,1.); n = normalMatrix*normal; e = normalize(-p.xyz); gl_Position = projectionMatrix*p; }',
      fragmentShader: 'uniform vec3 color; uniform float power; varying float h; varying vec3 n, e; void main(){ float a = pow(abs(dot(normalize(n),normalize(e))),2.2) * pow(max(h,0.),1.8) * power; gl_FragColor = vec4(color*a, a); }',
    });
    prop(spot, [-9, -5.4, -1.8, 1.8, 5.4, 9].map((x) => [x, 7.9, -4.95, 0, 0.9, 1]));
    this.beams = [-9, -5.4, -1.8, 1.8, 5.4, 9].map((x, i) => {
      const cone = new THREE.ConeGeometry(1.5, 8.5, 40, 1, true);
      cone.translate(0, -4.25, 0);
      const b = new THREE.Mesh(cone, this.beam);
      b.position.set(x, 7.3, -4.85);
      b.userData = { base: -x * 0.035, i };
      this.back.add(b);
      return b;
    });
  }

  boards() {
    this.boardTex = {};
    for (const [id, look] of Object.entries(LOOK)) {
      const t = canvasTexture(1024, 96, (c, w, h) => {
        c.fillStyle = '#07080c'; c.fillRect(0, 0, w, h);
        c.font = FONT.replace('%', 60); c.textBaseline = 'middle';
        c.fillStyle = `#${look.accent.toString(16).padStart(6, '0')}`;
        c.fillText(look.name, 40, h / 2 + 3);
        c.fillStyle = '#ffffff'; c.fillText('單挑場', 420, h / 2 + 3);
        c.fillStyle = `#${look.accent.toString(16).padStart(6, '0')}`;
        for (const x of [250, 700]) for (let i = 0; i < 4; i++) c.fillRect(x + i * 34, 30, 14, h - 60);
        c.fillStyle = 'rgba(0,0,0,.32)'; // LED 點陣質感
        for (let x = 0; x < w; x += 4) c.fillRect(x, 0, 1, h);
        for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);
      });
      t.wrapS = THREE.RepeatWrapping;
      t.repeat.x = 4;
      this.boardTex[id] = t;
    }
    this.board = new THREE.MeshBasicMaterial({ color: 0xffffff });
    mesh(this.back, new THREE.PlaneGeometry(40, 0.92), this.board, 0, 0.5, -6.55, false);
    mesh(this.back, box(40, 0.98, 0.1), std(0x0c0d12, 0.5), 0, 0.5, -6.62, false);
  }

  use(id) {
    this.id = id;
    for (const [k, s] of Object.entries(this.sets)) s.visible = k === id;
    const look = LOOK[id];
    this.scene.background = new THREE.Color(look.fog);
    this.scene.fog = new THREE.Fog(look.fog, 10, 30);
    this.beam.uniforms.color.value.setHex(look.accent).lerp(new THREE.Color(0xffffff), 0.45);
    this.glow.value.setHex(look.accent).lerp(new THREE.Color(0xffffff), 0.7).multiplyScalar(3);
    this.board.map = this.boardTex[id];
    this.board.color.setScalar(0.95);
    this.board.needsUpdate = true;
    this.back.visible = id !== 'darts';
    for (const l of this.rims) l.visible = id !== 'darts'; // 從背後打的光,飛鏢牆前用不到
    this.back.position.y = id === 'boxing' ? -1.05 : 0;
    this.back.position.z = id === 'badminton' ? -1.2 : 0;
  }

  /** 觀眾席依鏡頭距離沉到暗處,選手才跳得出來。 */
  depth(dist) { this.scene.fog.near = dist + 1.5; this.scene.fog.far = dist + 21; }

  /** 飛鏢機:命中的那一格亮起來閃三下。 */
  lightCell(slot, seg, big) {
    const u = this.sets.darts.lanes[slot], K = BOARD.r * PLAY;
    if (big) u.party = 0;
    if (!seg) return;
    const step = Math.PI / 10;
    u.cell.geometry.dispose();
    u.cell.geometry = seg.i < 0 ? new THREE.CircleGeometry(seg.r1 * K, 48) : new THREE.RingGeometry(seg.r0 * K, seg.r1 * K, 12, 1, Math.PI / 2 - (seg.i + 0.5) * step, step);
    u.cell.material.color.setHex(slot ? 0x4d7dff : 0xff5a3c).lerp(new THREE.Color(1, 1, 1), 0.35).multiplyScalar(1.5);
    u.lit = 0;
  }

  updateDarts(dt, time, turn) {
    const c = new THREE.Color();
    this.sets.darts.lanes.forEach((u, slot) => {
      const N = u.ring.count, party = u.party < 1.4;
      u.lit += dt; u.party += dt;
      u.cell.visible = u.lit < 0.9;
      u.cell.material.opacity = (0.55 + 0.45 * Math.cos(u.lit * 21)) * Math.max(0, 1 - u.lit / 0.9);
      for (let i = 0; i < N; i++) {
        const k = (((i / N - time * 0.22) % 1) + 1) % 1;
        if (party) c.setHSL(((i / N) * 2 + time) % 1, 1, 0.55).multiplyScalar(1.6);
        else c.setHex(slot ? 0x4d7dff : 0xff5a3c).multiplyScalar(turn === slot ? 0.5 + 1.5 * k ** 5 : 0.12);
        u.ring.setColorAt(i, c);
      }
      u.ring.instanceColor.needsUpdate = true;
    });
  }

  excite(n) { this.hype.value = Math.max(this.hype.value, n); }

  update(dt, time) {
    this.time.value = time;
    this.hype.value *= Math.exp(-0.9 * dt);
    if (this.board.map) this.board.map.offset.x = (time * 0.03) % 1;
    this.beam.uniforms.power.value = 0.24 + this.hype.value * 0.16;
    for (const b of this.beams) b.rotation.z = b.userData.base + Math.sin(time * 0.5 + b.userData.i * 1.3) * (0.1 + this.hype.value * 0.25);
  }
}
