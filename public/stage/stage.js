// 3D 舞台:渲染、鏡頭、後製,並把遊戲事件變成打擊感。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { Athlete, TEAM } from './athlete.js';
import { loadBody, loadProps, setFace } from './body.js';
import { Arena, LOOK } from './arena.js';
import { Fx, Ribbon } from './fx.js';
import { Motion } from './motion.js';
import { Lanes, SplitPass, laneX } from './lanes.js';
import { BOARD } from '../games/darts.js';
import { RANGE } from '../games/pingpong.js';

const FOV = 27, INTRO = 2.6; // 開場運鏡的秒數
// w,h: 一定要入鏡的範圍(公尺), y: 注視高度, tilt: 俯角
const SHOTS = {
  pingpong: { w: 5.5, h: 2.75, y: 1.0, tilt: 0.17, gear: 'paddle' },
  badminton: { w: 11, h: 5.4, y: 2.0, tilt: 0.15, gear: 'racket' },
  boxing: { w: 3.7, h: 2.55, y: 1.02, tilt: 0.1, gear: 'glove' },
};
const GAIN = {
  uniforms: { tDiffuse: { value: null }, center: { value: new THREE.Vector2(0.5, 0.5) }, punch: { value: 0 }, flash: { value: new THREE.Color(0, 0, 0) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 center; uniform float punch; uniform vec3 flash; varying vec2 vUv;
    void main(){
      vec2 d = vUv - center; vec3 c = vec3(0.);
      if (punch > .01) { // 重擊瞬間:放射模糊加色散
        for (int i = 0; i < 7; i++) { float k = float(i)/7.*.075*punch;
          c += vec3(texture2D(tDiffuse, vUv-d*k*1.35).r, texture2D(tDiffuse, vUv-d*k).g, texture2D(tDiffuse, vUv-d*k*.65).b)/7.; }
      } else c = texture2D(tDiffuse, vUv).rgb;
      vec2 q = vUv - .5; c *= 1. - dot(q,q)*.75;
      gl_FragColor = vec4(c + flash, 1.);
    }`,
};

/** 手機的個人視角:站在自己選手的斜後方。x 以自己這側為正;h,v 為水平與垂直視角下限。 */
const OWN = {
  // 桌球是第一人稱:只看得到自己的球拍
  pingpong: { first: true, eye: [2.85, 1.62], look: [0.1, 0.86], h: 58, v: 58 },
  badminton: { eye: [5.5, 2.9, 3.0], look: [0.2, 1.95, -0.3], h: 58, v: 46, follow: 0.8 },
  boxing: { eye: [2.0, 1.72, 1.75], look: [-0.12, 1.08, 0], h: 50, v: 42, follow: 0 },
};

export class Stage {
  /** lite: 手機用的輕量版(不做後製、少載貼圖);slot: 用哪位選手的視角。 */
  constructor(canvas, { lite = false, slot = 0 } = {}) {
    this.lite = lite;
    this.slot = slot;
    this.canvas = canvas;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)');
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: lite, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.1;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 60);
    this.quality = lite ? 0.8 : 1; // 跟不上 60fps 時自動降解析度
    this.size = '';
    this.look = { x: 0, y: 1, dist: 10, yaw: 0, zoom: 1 };
    this.split = new SplitPass(this.scene, this.camera);
    this.gain = new ShaderPass(GAIN);
    if (lite) return;
    this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
    this.composer.addPass(this.split);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.6, 1.5);
    for (const p of [this.bloom, this.gain, new OutputPass(), new FXAAPass()]) this.composer.addPass(p);
  }

  async load() {
    const tl = new THREE.TextureLoader(), dir = '/assets/textures/';
    const repeat = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
    const [clothNormal, leatherNormal] = await Promise.all(['cloth_nor.jpg', 'leather_nor.jpg'].map((f) => tl.loadAsync(dir + f).then(repeat)));
    const [people, props] = await Promise.all([loadBody({ clothNormal, leatherNormal }, this.lite), loadProps()]);
    this.models = { ...people, ...props };
    const canvas = clothNormal.clone(); // 擂台帆布的織紋
    canvas.repeat.set(9, 9);
    if (this.lite) {
      const diff = await tl.loadAsync(`${dir}wood_diff.jpg`), { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
      diff.wrapS = diff.wrapT = THREE.RepeatWrapping; diff.repeat.set(14, 10); diff.colorSpace = THREE.SRGBColorSpace;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.34;
      pmrem.dispose();
      return this.build({ diff, nor: null, rough: null, canvas });
    }
    const [diff, nor, rough, matNor, matRough, hdr, ringHdr] = await Promise.all([
      ...['wood_diff.jpg', 'wood_nor.jpg', 'wood_rough.jpg', 'mat_nor.jpg', 'mat_rough.jpg'].map((f) => tl.loadAsync(dir + f)),
      ...['gym.hdr', 'ring.hdr'].map((f) => new HDRLoader().loadAsync(dir + f)),
    ]);
    for (const t of [diff, nor, rough]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(14, 10); t.anisotropy = 8; }
    for (const t of [matNor, matRough]) { repeat(t); t.repeat.set(5, 3); t.anisotropy = 8; }
    diff.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.air = { gym: pmrem.fromEquirectangular(hdr).texture, ring: pmrem.fromEquirectangular(ringHdr).texture }; // 拳擊用真實拳館的光
    this.scene.environment = this.air.gym;
    this.scene.environmentIntensity = 0.42;
    hdr.dispose();
    ringHdr.dispose();
    pmrem.dispose();
    this.build({ diff, nor, rough, canvas, mat: { normalMap: matNor, roughnessMap: matRough } });
  }

  build(textures) {
    this.arena = new Arena(this.scene, textures, this.models, this.lite);
    if (this.lite) this.arena.key.shadow.mapSize.set(1024, 1024);
    this.fx = new Fx(this.scene, this.camera);
    this.teams = {};
    for (const [id, s] of Object.entries(SHOTS)) {
      this.teams[id] = [0, 1].map((slot) => {
        const a = new Athlete(slot, s.gear);
        a.root.visible = false;
        this.scene.add(a.root);
        return a;
      });
    }
    this.buildBalls();
    this.lanes = new Lanes(this.scene);
    if (this.lite) { // 第一人稱的球拍:每隊一支,跟著手指走
      this.paddles = this.teams.pingpong.map((a) => a.tool.clone());
      for (const p of this.paddles) { p.visible = false; this.scene.add(p); }
    }
    this.trail = new Ribbon(this.scene, 16, 0.1);
    this.arcs = [0, 1].map(() => new Ribbon(this.scene, 11, 0.26));
    this.reset();
  }

  buildBalls() {
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.042, 24, 16), new THREE.MeshStandardMaterial({ color: 0xff8a1f, roughness: 0.35, emissive: 0xff6a00, emissiveIntensity: 0.45 }));
    this.ball.castShadow = true;

    this.shuttle = new THREE.Group();
    const cork = new THREE.Mesh(new THREE.SphereGeometry(0.052, 20, 14), new THREE.MeshStandardMaterial({ color: 0xf2e6cf, roughness: 0.6 }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 8, 24), new THREE.MeshStandardMaterial({ color: 0xff3b30, roughness: 0.5 }));
    ring.rotation.y = Math.PI / 2;
    ring.position.x = -0.012;
    this.shuttle.add(cork, ring);
    for (let i = 0; i < 16; i++) { // 16 根羽毛
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.046), white.clone());
      f.material.side = THREE.DoubleSide;
      f.material.emissive.setHex(0x30333a);
      const holder = new THREE.Group();
      f.position.set(-0.13, 0.077, 0);
      f.rotation.set(Math.PI / 2 - 0.35, 0, 0);
      const tilt = new THREE.Group();
      tilt.rotation.z = -0.3;
      tilt.position.y = 0;
      tilt.add(f);
      holder.add(tilt);
      holder.rotation.x = (i / 16) * Math.PI * 2;
      f.castShadow = i % 2 === 0;
      this.shuttle.add(holder);
    }
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.19, 0.25, 40), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.85, depthWrite: false }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.035;
    this.scene.add(this.ball, this.shuttle, this.marker);
    // 時機圈:cue 往內縮的圈, goal 固定的目標圈;細線加淡淡的深色外框,看得清楚又不擋畫面
    const hoop = (inner, outer, order, color = '#ffffff') => {
      const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 64), new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
      m.renderOrder = order;
      return m;
    };
    this.cue = new THREE.Group();
    this.cueRim = hoop(0.81, 1.03, 6, '#0a0b10');
    this.cueRing = hoop(0.84, 1, 7);
    this.cue.add(this.cueRim, this.cueRing);
    this.goal = new THREE.Group();
    this.goalRing = hoop(0.84, 1, 7);
    this.goal.add(this.goalRing);
    this.goal.visible = false;
    this.scene.add(this.cue, this.goal);
  }

  /** 縮圈提示:圈縮到球上 = 該揮拍了。 */
  moveCue(game) {
    const { cue, goal } = this;
    cue.visible = goal.visible = false;
    this.ready = null;
    if (game.state !== 'rally') return;
    const slot = 1 - (game.id === 'pingpong' ? game.path.shooter : game.last);
    let gap, now;
    if (game.id === 'pingpong') { // 目標圈標出球會到哪裡,外圈縮到跟它一樣大 = 球到了
      const { path } = game;
      if (!this.lite || slot !== this.slot || path.missed) return;
      gap = path.tc - path.t;
      if (gap > 1.1) return;
      now = gap < 0.09;
      const size = 0.095, on = Math.abs((this.mine?.w ?? 0) - path.wb) < 0.2, color = on ? '#7dff9b' : '#ffd02e'; // 拍子擋對位置就變綠
      goal.visible = cue.visible = true;
      goal.position.set(path.contact, path.zc, path.wb);
      cue.position.copy(goal.position);
      goal.scale.setScalar(size);
      cue.scale.setScalar(size + Math.min(0.1, Math.max(0, gap) * 0.14));
      this.goalRing.material.color.set(color);
      this.cueRing.material.color.set(color);
      this.goalRing.material.opacity = this.cueRing.material.opacity = Math.min(1, (1.1 - gap) * 5);
      this.cueRim.material.opacity = this.cueRing.material.opacity * 0.4;
      this.ready = now ? slot : null;
      return;
    } else {
      const p = game.players[slot], b = game.shuttle, side = slot ? 1 : -1;
      if (b.x * side < 0) return;
      const d = Math.hypot(b.x - (p.x - side * 0.3), b.z - (p.y + 1.5));
      now = game.reachable(slot);
      gap = Math.max(0, d - 1.05) / 3;
      if (gap > 0.62) return;
      cue.position.set(b.x, b.z, 0.06);
      cue.scale.setScalar(0.2 + gap * 0.8);
    }
    cue.visible = true;
    this.ready = now ? slot : null; // 手機按鈕亮起來用
    this.cueRing.material.color.set(now ? '#ffffff' : TEAM[slot].css);
    this.cueRing.material.opacity = now ? 1 : 1 - (gap / 0.62) * 0.8;
    this.cueRim.material.opacity = this.cueRing.material.opacity * 0.4;
  }

  reset() {
    this.fx?.reset();
    this.lanes?.reset();
    this.trail?.clear();
    this.arcs?.forEach((a) => a.clear());
    (this.motion ??= new Motion()).reset();
    this.vis = this.motion.vis;
    this.hand = { d: 1.7, h: 1.02, swing: 9, shooter: null }; this.mine = null; this.finger = null;
    this.kick = 0; this.shake = 0; this.flash = 0; this.heat = null; this.party = null; this.close = 0; this.intro = INTRO; this.look.dist = 0;
  }

  /** 遊戲事件 → 特效。 */
  event(ev, game) {
    const id = game?.id, fx = this.lite && OWN[id]?.first ? this.nearFx(ev.slot) : this.fx, team = TEAM[ev.slot], x = ev.x + (id === 'darts' ? laneX(ev.slot) : 0), y = ev.z;
    this.fx.side = ev.w ?? 0;
    this.fx.front = this.lite && OWN[id]?.first ? 0 : 1;
    if (ev.e === 'award') {
      fx.word(ev.text, x, y - 0.5, '#ffe27a', 0.3);
      fx.flare(x, y, 2.4, { life: 0.5, color: 0xffd34d, power: 1.6 });
      fx.burst(x, y, 70, { speed: 6, color: 0xffd34d, size: 0.015, life: 0.8 });
      this.arena.lightCell(ev.slot, null, true);
      this.arena.excite(1);
      this.lanes.hit(ev.slot, 0.8);
    } else if (ev.text) fx.word(ev.text, x, y + (id === 'badminton' ? 0.75 : id === 'darts' && ev.z > BOARD.y + 0.2 ? -0.3 : id === 'darts' ? 0.3 : 0.42), team.css, id === 'badminton' ? 0.62 : id === 'boxing' ? 0.24 : id === 'darts' ? 0.22 : 0.3);
    const court = id !== 'boxing', big = id === 'badminton' ? 1.7 : 1;
    const ahead = ev.slot ? Math.PI : 0;
    this.motion.event(ev, game);
    if (ev.e === 'hit') {
      this.heat = null;
      fx.flare(x, y, (ev.perfect ? 0.95 : 0.5) * big, { mode: 1, life: 0.2, color: ev.perfect ? 0xffe6a0 : 0xffffff, power: ev.perfect ? 1.8 : 1.1 });
      fx.burst(x, y, ev.perfect ? 20 : 8, { speed: (ev.perfect ? 4.4 : 2.6) * big, dir: ahead, spread: 1.1, color: ev.perfect ? 0xffd36b : 0xffffff, size: 0.012 * big });
      if (ev.perfect) { fx.flare(x, y, 1.15 * big, { life: 0.26, color: 0xffd36b, power: 1.1 }); this.hitCamera(x, y, 0.35); }
      else this.shake = Math.max(this.shake, 0.12);
    } else if (ev.e === 'smash') {
      this.heat = team.main;
      fx.flare(x, y, 1.7 * big, { mode: 1, life: 0.3, color: 0xffffff, power: 2.2 });
      fx.flare(x, y, 2 * big, { life: 0.36, color: team.main, power: 2.4 });
      fx.burst(x, y, 44, { speed: 7.5 * big, dir: ahead, spread: court ? 0.9 : 1.3, color: team.main, size: 0.017 * big, life: 0.5 });
      fx.burst(x, y, 18, { speed: 9 * big, dir: ahead, spread: 0.6, color: 0xffffff, size: 0.012 * big });
      if (!court) fx.burst(x, y, 16, { speed: 3.4, dir: ahead, spread: 1.4, color: 0xdff1ff, size: 0.02, drops: true, life: 0.7 }); // 汗水
      this.hitCamera(x, y, 1);
      this.flash = 0.22;
      this.arena.excite(0.45);
    } else if (ev.e === 'punch') {
      fx.flare(x, y, 0.85, { mode: 1, life: 0.2, color: 0xfff0c9, power: 1.8 });
      fx.flare(x, y, 0.75, { life: 0.22, color: 0xffffff, power: 0.9 });
      fx.burst(x, y, 12, { speed: 4.4, dir: ahead, spread: 1.2, color: 0xffc98a, size: 0.012 });
      fx.burst(x, y, 7, { speed: 2.6, dir: ahead, spread: 1.4, color: 0xdff1ff, size: 0.017, drops: true, life: 0.6 });
      this.hitCamera(x, y, 0.45);
    } else if (ev.e === 'block') {
      fx.flare(x, y, 0.65, { life: 0.2, color: 0x9fd0ff, power: 1.4 });
      fx.burst(x, y, 6, { speed: 2.4, dir: ahead + Math.PI, spread: 1, color: 0x9fd0ff, size: 0.01 });
      this.shake = Math.max(this.shake, 0.2);
    } else if (ev.e === 'stick') {
      const big = ev.kind === 'big', good = big || ev.kind === 'good';
      fx.flare(x, y, big ? 1.5 : 0.5, { life: big ? 0.38 : 0.22, color: big ? 0xffd34d : 0xffffff, power: big ? 2.2 : 0.9 });
      fx.flare(x, y, big ? 1.5 : 0.5, { mode: 1, life: 0.26, color: 0xffffff, power: big ? 2 : 1 });
      fx.burst(x, y, big ? 46 : good ? 18 : 7, { speed: big ? 5 : 2.6, color: big ? 0xffd34d : team.main, size: 0.013, life: big ? 0.55 : 0.35 });
      this.arena.lightCell(ev.slot, ev.seg, big);
      this.lanes.hit(ev.slot, big ? 1 : good ? 0.5 : 0.25);
      if (big) this.arena.excite(0.8);
    } else if (ev.e === 'bounce') {
      fx.flare(x, y + 0.012, 0.34 * big, { flat: true, life: 0.28, color: 0xffffff, power: 0.8 });
      if (id === 'badminton') fx.puff(x, 0, 4, 0.4, 0xd8e8dd);
      if (this.heat) fx.burst(x, y, 14, { speed: 4, dir: Math.PI / 2, spread: 1, color: this.heat, size: 0.013 });
    } else if (ev.e === 'ko') {
      this.hitCamera(0, 1.3, 1.5);
      this.flash = 0.5;
      this.close = 1;
      this.arena.excite(1);
    } else if (ev.e === 'point') this.arena.excite(0.7);
    else if (ev.e === 'win') { this.party = ev.slot; fx.party(ev.slot); this.arena.excite(1.4); }
  }

  hitCamera(x, y, k) {
    this.kick = Math.max(this.kick, k);
    this.shake = Math.max(this.shake, k);
    this.focus = { x, y };
  }

  use(id) {
    this.id = id;
    this.arena.use(id);
    if (this.air) this.scene.environment = id === 'boxing' ? this.air.ring : this.air.gym;
    for (const [k, t] of Object.entries(this.teams)) for (const a of t) a.root.visible = k === id;
    this.lanes.root.visible = id === 'darts';
    this.ball.visible = id === 'pingpong';
    this.shuttle.visible = id === 'badminton';
    this.look.dist = 0; // 換場時鏡頭直接到位
    this.settled = false; // 每種場景吃的效能不同,重新評估
    this.window = null;
    this.before = 0;
  }

  /** dt: 真實時間, sdt: 遊戲時間(停格時為 0), area: 舞台在視窗中的範圍。 */
  draw(game, { dt, sdt, time, area }) {
    if (this.id !== game.id) this.use(game.id);
    this.resize();
    this.adapt(dt);
    const calm = this.calm.matches;
    this.split.views = null;
    this.split.width = this.canvas.clientWidth;
    if (game.id === 'darts') return this.drawDarts(game, { dt, sdt, time, area, calm });
    const pos = this.moveBall(game);
    this.cue.visible = this.goal.visible = false;
    if (this.lite) this.holdPaddle(game, dt);
    if (game.id === 'pingpong' || game.id === 'badminton') this.moveCue(game);
    this.moveAthletes(game, sdt, time);
    this.arena.update(dt, time);
    this.fx.update(dt);
    this.trail.flat = this.lite && Boolean(OWN[game.id].first);
    if (this.lite) this.ownCamera(game, dt, time, area);
    else this.moveCamera(game, pos, dt, time, area);

    const g = this.gain.uniforms;
    g.punch.value = calm ? 0 : this.kick;
    this.flash *= Math.exp(-14 * dt);
    g.flash.value.setScalar(calm ? 0 : this.flash);
    this.kick *= Math.exp(-7.5 * dt);
    this.shake *= Math.exp(-8 * dt);
    this.render(dt);
  }

  drawDarts(game, { dt, sdt, time, area, calm }) {
    this.cue.visible = this.goal.visible = this.ball.visible = this.shuttle.visible = this.marker.visible = false;
    const flight = this.lanes.update(game, sdt, time, area, this.canvas.clientHeight, calm, this.lite ? (game.winner === null ? game.turn : this.slot) : null);
    this.split.views = this.lanes.views;
    this.trail.width = 0.035;
    this.trail.material.uniforms.color.value.setHex(TEAM[game.turn].main).multiplyScalar(2);
    this.trail.push(flight);
    this.arena.update(dt, time);
    this.arena.updateDarts(dt, time, game.winner === null ? game.turn : -1);
    this.arena.depth(4);
    this.camera.quaternion.identity(); // 特效面向鏡頭用
    this.fx.update(dt);
    this.gain.uniforms.punch.value = 0; // 分割畫面不做全畫面模糊,才不會干擾另一邊
    this.gain.uniforms.flash.value.setScalar(0);
    this.render(dt, this.lanes.views[0].camera);
  }

  render(dt, camera = this.camera) {
    if (this.lite) this.renderer.render(this.scene, camera);
    else this.composer.render(dt);
  }

  /** 第一人稱時,自己這邊的特效離眼睛很近:縮小,文字移到桌子上方。 */
  nearFx(slot) {
    const { fx } = this, k = 0.4, ahead = this.slot ? -1.5 : 1.5;
    if (slot !== this.slot) return { flare: (...a) => fx.flare(...a), burst: (...a) => fx.burst(...a), puff: (...a) => fx.puff(...a), party: (...a) => fx.party(...a), word: (t, x, y, c, s) => fx.word(t, x, y, c, s * 0.8) };
    return {
      flare: (x, y, size, o) => fx.flare(x, y, size * k, o),
      burst: (x, y, n, o = {}) => fx.burst(x, y, Math.ceil(n * 0.6), { ...o, size: (o.size ?? 0.016) * 0.6 }),
      puff() {}, party: (...a) => fx.party(...a),
      word: (t, x, y, c, s) => fx.word(t, x + ahead, 1.62, c, s * 0.6),
    };
  }

  ownCamera(game, dt, time, area) {
    if (OWN[game.id].first) return this.eyeCamera(game, dt, time, area);
    const o = OWN[game.id], s = this.slot ? 1 : -1, c = this.camera, L = this.look;
    const me = game.id === 'boxing' ? 0 : (game.players[this.slot].x * s - 2.3) * o.follow;
    if (!L.dist) L.x = me;
    L.dist = 1;
    L.x += (me - L.x) * (1 - Math.exp(-5 * dt));
    this.close *= Math.exp(-0.75 * dt);
    const amp = this.calm.matches ? 0 : this.shake * 0.03, jx = Math.sin(time * 97) * amp, jy = Math.cos(time * 83) * amp, push = 1 - 0.05 * Math.min(1.4, this.kick);
    const [ex, ey, ez] = o.eye, [lx, ly, lz] = o.look;
    c.position.set(s * (lx + (ex - lx) * push + L.x) + jx, ly + (ey - ly) * push + jy, lz + (ez - lz) * push);
    c.lookAt(s * (lx + L.x * 0.6) + jx * 0.5, ly + jy * 0.5, lz);
    // 觀眾席轉到鏡頭正前方
    const dx = -s * (ex - lx), dz = lz - ez, n = Math.hypot(dx, dz);
    this.faceCrowd(dx / n, dz / n, game.id === 'badminton' ? 1.2 : 0);
    this.arena.depth(n + 2);
    this.lens(o, area, 0.5);
  }

  /** 從自己的眼睛看出去:鏡頭固定,手指和球拍的對應才不會飄。 */
  eyeCamera(game, dt, time, area) {
    const o = OWN[game.id], s = this.slot ? 1 : -1, c = this.camera, L = this.look, [ex, ey] = o.eye, [lx, ly] = o.look;
    L.dist = 1;
    const amp = this.calm.matches ? 0 : this.shake * 0.012, jx = Math.sin(time * 97) * amp, jy = Math.cos(time * 83) * amp;
    c.position.set(s * ex, ey + jy, jx);
    c.lookAt(s * lx, ly + jy, jx);
    this.faceCrowd(-s, 0, 0);
    this.arena.depth(4.5);
    this.lens(o, area, 0.06);
  }

  /** 自己的球拍:在手指正上方,球快到時高度自動對準。finger 為畫面座標 -1..1;結果放在 mine.w。 */
  holdPaddle(game, dt) {
    const first = Boolean(OWN[game.id]?.first);
    this.paddles.forEach((m, slot) => { m.visible = first && slot === this.slot; });
    if (!first) return;
    const s = this.slot ? 1 : -1, m = this.paddles[this.slot], H = this.hand, c = this.camera, { path } = game, { clamp, lerp, smoothstep } = THREE.MathUtils;
    const mine = game.state === 'rally' && path.shooter !== this.slot, gap = mine ? path.tc - path.t : 9;
    H.d += ((mine && !path.missed ? Math.abs(path.contact) : 1.66) - H.d) * (1 - Math.exp(-9 * dt));
    this.mine ??= { w: game.players[this.slot].w };
    let h = 1.0;
    if (this.finger) {
      const ray = new THREE.Vector3(this.finger.x, this.finger.y, 0.5).unproject(c).sub(c.position), k = (s * H.d - c.position.x) / ray.x;
      this.mine.w = clamp(c.position.z + ray.z * k, -RANGE, RANGE);
      h = clamp(c.position.y + ray.y * k + 0.13, 0.9, 1.6);
    }
    H.h += (h - H.h) * (1 - Math.exp(-28 * dt));
    // 擊球:手機先演出來,不等大螢幕回報
    if (path && path.shooter === this.slot && H.shooter !== this.slot && H.swing > 0.3) H.swing = 0;
    H.shooter = path ? path.shooter : null;
    H.swing += dt;
    const near = 1 - smoothstep(gap, 0, 0.22), push = H.swing < 0.34 ? Math.sin(Math.PI * Math.sqrt(H.swing / 0.34)) : 0;
    const w = mine && Math.abs(path.wb - this.mine.w) < 0.25 ? lerp(this.mine.w, path.wb, near * 0.6) : this.mine.w;
    const flat = 1 - smoothstep(H.d, 1.05, 1.5), tilt = lerp(0.12, 1.15, flat) + push * 0.55; // 網前短球:拍子放平,不切進桌子
    const y = new THREE.Vector3(-s * Math.sin(tilt), Math.cos(tilt), s * 0.22 * (1 - flat)).normalize();
    const x = new THREE.Vector3(s, 0, 0).addScaledVector(y, -s * y.x).normalize(), z = new THREE.Vector3().crossVectors(x, y);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    m.position.set(s * (H.d - push * 0.24), lerp(H.h, path?.zc ?? 1, mine && !path.missed ? near : 0) + push * 0.06, w).addScaledVector(y, -0.165);
  }

  /** 觀眾席轉到鏡頭看過去的那一面。 */
  faceCrowd(dx, dz, off) {
    const { back } = this.arena;
    back.rotation.y = -Math.atan2(dx, -dz);
    back.position.x = dx * off;
    back.position.z = dz * off;
  }

  lens(o, area, near) {
    const c = this.camera, W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    c.near = near;
    const view = area.w / area.h, rad = THREE.MathUtils.degToRad, tan = Math.max(Math.tan(rad(o.v / 2)), Math.tan(rad(o.h / 2)) / view) * (H / area.h);
    c.fov = THREE.MathUtils.radToDeg(Math.atan(tan)) * 2;
    c.aspect = W / H;
    c.setViewOffset(W, H, W / 2 - (area.x + area.w / 2), H / 2 - (area.y + area.h / 2), W, H);
    c.updateMatrixWorld();
    this.cue.quaternion.copy(c.quaternion);
    this.goal.quaternion.copy(c.quaternion);
  }

  moveBall(game) {
    if (game.id === 'boxing') { this.marker.visible = false; this.trail.push(null); return { x: 0, y: 1.2 }; }
    let p;
    if (game.id === 'pingpong') {
      const b = game.ball(), last = this.ball.position;
      const vx = b.x - last.x, vy = b.z - last.y, v = Math.min(1, Math.hypot(vx, vy) * 4);
      last.set(b.x, b.z, b.w);
      this.ball.rotation.z = Math.atan2(vy, vx);
      this.ball.scale.set(1 + v * 0.55, 1 - v * 0.18, 1 - v * 0.18); // 速度感:沿飛行方向拉長
      this.marker.visible = false;
      p = last;
    } else {
      const b = game.shuttle;
      this.shuttle.position.set(b.x, b.z, 0);
      const goal = b.vx || b.vz ? Math.atan2(b.vz, b.vx) : -Math.PI / 2, cur = this.shuttle.rotation.z;
      this.shuttle.rotation.z = cur + Math.atan2(Math.sin(goal - cur), Math.cos(goal - cur)) * 0.35;
      this.marker.visible = game.state === 'rally' && game.landing !== null;
      if (this.marker.visible) {
        this.marker.position.x = game.landing;
        this.marker.scale.setScalar(1 + Math.max(0, b.z) * 0.16);
      }
      p = this.shuttle.position;
    }
    const last = this.trail.points.at(-1);
    if (last && Math.hypot(last.x - p.x, last.y - p.y) > 1.6) this.trail.clear();
    this.trail.width = (this.heat ? 0.2 : 0.085) * (game.id === 'badminton' ? 1.5 : this.trail.flat ? 0.55 : 1);
    this.trail.material.uniforms.color.value.set(this.heat ?? 0xffffff).multiplyScalar(this.heat ? 2.6 : 0.9);
    this.trail.push(game.state === 'rally' ? p : null);
    return p;
  }

  moveAthletes(game, dt, time) {
    const tip = new THREE.Vector3();
    this.motion.step(game, this.teams[game.id], dt, time, this.party);
    this.teams[game.id].forEach((a, slot) => {
      const vis = this.vis[slot], p = game.players[slot];
      // 揮擊殘影
      const first = this.lite && slot === this.slot && Boolean(OWN[game.id].first);
      a.root.visible = !first; // 第一人稱只看得到自己的球拍
      const won = this.party === slot || (p.down === false && game.state === 'end' && game.result?.winner === slot);
      setFace(a.skin, time, p.down ? 1 : p.recoil > 0.22 ? 2 : won ? 3 : 0);
      const swinging = game.id === 'boxing' ? p.act && p.act.t < p.act.up + 0.06 && p.act.t > p.act.up * 0.45 : !first && p.swing < 0.2;
      const arc = this.arcs[slot];
      arc.material.uniforms.color.value.setHex(TEAM[slot].main).multiplyScalar(1.7);
      arc.width = game.id === 'badminton' ? 0.3 : 0.2;
      if (dt > 0) arc.push(swinging ? a.tip(tip, p.act?.hand === 'r' ? 1 : 0) : null, 0.9); // 停格時殘影也停住

      // 腳步煙塵
      if (game.id === 'badminton') {
        const air = p.y > 0;
        if (air !== vis.wasAir) this.fx.puff(p.x, 0, air ? 3 : 5, 0.4, 0xcfe3d6);
        vis.wasAir = air;
        if (p.run - vis.step > 1.3 && !air) { vis.step = p.run; this.fx.puff(p.x, 0, 1, 0.26, 0xcfe3d6); }
      }
      if (p.down && !vis.thud && game.timer < 1.62) { vis.thud = true; this.fx.puff(p === game.players[0] ? -1.3 : 1.3, 0, 9, 0.7, 0xd9d6e6); this.shake = 0.7; }
      if (!p.down) vis.thud = false;
    });
  }

  moveCamera(game, pos, dt, time, area) {
    const s = SHOTS[game.id], W = this.canvas.clientWidth, H = this.canvas.clientHeight, L = this.look;
    const scale = Math.min(area.w / s.w, area.h / s.h);
    const full = H / scale / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.close *= Math.exp(-0.75 * dt);
    const near = game.id === 'boxing' ? this.close : 0;
    const goal = {
      x: THREE.MathUtils.clamp(pos.x, -4, 4) * 0.05 + (this.focus?.x ?? 0) * this.kick * 0.1,
      y: s.y + (game.id === 'badminton' ? Math.max(0, pos.y - 3.4) * 0.3 : 0) - near * 0.25,
      dist: full * (1 - 0.055 * Math.min(1.4, this.kick) - near * 0.2),
      yaw: pos.x * 0.011 + Math.sin(time * 0.25) * 0.012 + near * 0.42,
    };
    const ko = game.id === 'boxing' && game.players.findIndex((p) => p.down); // 有人倒下:鏡頭退開、跟過去
    if (ko === 0 || ko === 1) { goal.dist = full * 1.12; goal.x = ko ? 0.75 : -0.75; goal.y -= 0.22; }
    let sweep = 0;
    if (this.intro > 0) { // 開場:從高處的全景滑進場內
      const e = sweep = this.calm.matches ? 0 : THREE.MathUtils.smootherstep(this.intro / INTRO, 0, 1);
      this.intro -= dt;
      goal.dist *= 1 + 0.7 * e; goal.y += 1.15 * e; goal.yaw += 0.42 * e;
    }
    this.arena.rims.forEach((l, i) => { l.intensity = (i ? 3 : 2.4) * (1 - 0.85 * sweep); }); // 斜著看時,地板反光太刺眼
    if (!L.dist) Object.assign(L, goal);
    const k = 1 - Math.exp(-7 * dt);
    for (const key in goal) L[key] += (goal[key] - L[key]) * (key === 'dist' ? 1 - Math.exp(-18 * dt) : k);

    const amp = this.calm.matches ? 0 : this.shake * L.dist * 0.0062;
    const jx = (Math.sin(time * 97) + Math.sin(time * 61)) * amp, jy = (Math.cos(time * 83) + Math.sin(time * 53)) * amp;
    const c = this.camera, tilt = s.tilt - near * 0.05 + sweep * 0.06;
    c.position.set(L.x + Math.sin(L.yaw) * L.dist + jx, L.y + Math.sin(tilt) * L.dist + jy, Math.cos(L.yaw) * Math.cos(tilt) * L.dist);
    c.lookAt(L.x + jx * 0.6, L.y + jy * 0.6, 0);
    this.arena.depth(L.dist);
    c.aspect = W / H;
    c.setViewOffset(W, H, W / 2 - (area.x + area.w / 2), H / 2 - (area.y + area.h / 2), W, H);
    c.updateMatrixWorld();
    if (this.focus) {
      const f = new THREE.Vector3(this.focus.x, this.focus.y, 0).project(c);
      this.gain.uniforms.center.value.set(f.x / 2 + 0.5, f.y / 2 + 0.5);
    }
  }

  resize() {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const ratio = Math.min(this.lite ? 2 : 1.25, devicePixelRatio || 1) * this.quality, key = `${W}x${H}@${ratio}`;
    if (key === this.size) return;
    this.size = key;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(W, H, false);
    if (this.lite) return;
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(W, H);
    this.bloom.setSize((W * ratio) / 2, (H * ratio) / 2); // 光暈本來就糊,半解析度就夠
  }

  /** 每 1.5 秒看一次平均,跟不上就降解析度:打擊時機比畫素重要。降了也沒變快(例如 30Hz 螢幕)就還原。 */
  adapt(dt) {
    if (document.hidden || dt > 0.25 || this.settled) return;
    const w = (this.window ??= { t: 0, n: 0 });
    w.t += dt; w.n++;
    if (w.t < 1.5) return;
    const avg = w.t / w.n;
    this.window = { t: 0, n: 0 };
    if (this.before && avg > this.before * 0.95) { this.quality = this.kept; this.settled = true; return; }
    this.before = 0;
    if (avg < 0.0195 || this.quality <= 0.6) return;
    this.before = avg;
    this.kept = this.quality;
    this.quality = Math.max(0.6, this.quality - 0.2);
  }
}
export { LOOK };
