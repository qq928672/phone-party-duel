// 打擊特效:火花、衝擊波、爆閃、煙塵、揮擊殘影、彩帶、浮字。
import * as THREE from 'three';

const rand = (a, b) => a + Math.random() * (b - a);

/** 跟著物件走的光帶。 */
export class Ribbon {
  constructor(scene, n, width) {
    this.n = n; this.width = width; this.points = [];
    this.pos = new Float32Array(n * 6);
    this.alpha = new Float32Array(n * 2);
    const g = new THREE.BufferGeometry(), index = [];
    for (let i = 0; i < n - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(index);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: 'attribute float alpha; varying float a; void main(){ a = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform vec3 color; varying float a; void main(){ gl_FragColor = vec4(color, a); }',
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  clear() { this.points.length = 0; }

  /** p 為 null 時不加新點,讓殘影自然收掉。 */
  push(p, strength = 1) {
    if (p) this.points.push({ x: p.x, y: p.y, z: p.z, s: strength });
    if (this.points.length > this.n || (!p && this.points.length)) this.points.shift();
    const { points: q, pos, alpha } = this;
    this.mesh.visible = q.length > 1;
    if (q.length < 2) return;
    for (let i = 0; i < this.n; i++) {
      const k = Math.min(i, q.length - 1), a = q[Math.max(0, k - 1)], b = q[Math.min(q.length - 1, k + 1)], c = q[k];
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, t = (k + 1) / q.length;
      const w = (this.width * t) / 2, nx = (-dy / len) * w, ny = (dx / len) * w;
      if (this.flat) pos.set([c.x, c.y, c.z + w, c.x, c.y, c.z - w], i * 6); // 順著球的方向看時,殘影要攤平才看得到
      else pos.set([c.x + nx, c.y + ny, c.z, c.x - nx, c.y - ny, c.z], i * 6);
      alpha[i * 2] = alpha[i * 2 + 1] = t * t * 0.65 * c.s;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.alpha.needsUpdate = true;
  }
}

const SPARKS = 320, CONFETTI = 260;

export class Fx {
  constructor(scene, camera) {
    this.camera = camera;
    this.side = 0; // 特效發生的橫向位置
    this.front = 1; // 側面看時往鏡頭靠一點,第一人稱時設 0
    this.group = new THREE.Group();
    scene.add(this.group);

    const bar = new THREE.BoxGeometry(1, 1, 1);
    this.sparkMesh = new THREE.InstancedMesh(bar, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), SPARKS);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.setColorAt(0, new THREE.Color());
    this.sparks = Array.from({ length: SPARKS }, () => ({ life: 0 }));
    this.nextSpark = 0;
    this.confettiMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.07, 0.11), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.4 }), CONFETTI);
    this.confettiMesh.frustumCulled = false;
    this.confettiMesh.setColorAt(0, new THREE.Color());
    this.confetti = Array.from({ length: CONFETTI }, () => ({ life: 0 }));
    this.group.add(this.sparkMesh, this.confettiMesh);

    // 衝擊波與爆閃共用一個著色器:mode 0 = 環,1 = 星芒
    const quad = new THREE.PlaneGeometry(1, 1);
    this.flares = Array.from({ length: 14 }, () => {
      const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { color: { value: new THREE.Color() }, t: { value: 1 }, mode: { value: 0 }, seed: { value: 0 } },
        vertexShader: 'varying vec2 p; void main(){ p = uv*2.-1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform vec3 color; uniform float t, mode, seed; varying vec2 p;
          void main(){ float r = length(p), a;
            if (mode < .5) { float w = mix(.22,.03,t); a = smoothstep(w,0.,abs(r-(.95-w)*mix(.35,1.,t))) * (1.-t); }
            else { float an = atan(p.y,p.x); float ray = pow(abs(sin(an*3.+seed)),14.) + .7*pow(abs(sin(an*5.+seed*2.)),22.);
              a = (exp(-r*7.)*1.6 + ray*exp(-r*2.6)*(1.-smoothstep(.55,1.,r))) * (1.-t)*(1.-t); }
            gl_FragColor = vec4(color*a, a); }`,
      }));
      m.visible = false;
      this.group.add(m);
      return m;
    });
    this.nextFlare = 0;

    const soft = document.createElement('canvas');
    soft.width = soft.height = 64;
    const c = soft.getContext('2d'), grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,.55)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = grad; c.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(soft);
    this.puffs = Array.from({ length: 26 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false;
      this.group.add(s);
      return s;
    });
    this.nextPuff = 0;
    this.words = [];
  }

  reset() {
    for (const w of this.words) this.dropWord(w);
    this.words = [];
    for (const s of [...this.sparks, ...this.confetti]) s.life = 0;
    for (const m of [...this.flares, ...this.puffs]) m.visible = false;
  }

  burst(x, y, n, { speed = 4, color = 0xffffff, dir = 0, spread = Math.PI, size = 0.016, gravity = 9, life = 0.4, drops = false } = {}) {
    const c = new THREE.Color(color);
    if (!drops) c.multiplyScalar(2.2);
    for (let i = 0; i < n; i++) {
      const a = dir + rand(-spread, spread), v = speed * rand(0.35, 1.15), id = this.nextSpark++ % SPARKS;
      Object.assign(this.sparks[id], { x, y, z: this.side + rand(-0.04, 0.12), vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(-1, 1.6) * speed * 0.25, life: life * rand(0.6, 1.2), max: life, size, gravity, drops });
      this.sparkMesh.setColorAt(id, c);
    }
    this.sparkMesh.instanceColor.needsUpdate = true;
  }

  flare(x, y, size, { color = 0xffffff, mode = 0, life = 0.3, flat = false, power = 1.6 } = {}) {
    const m = this.flares[this.nextFlare++ % this.flares.length], u = m.material.uniforms;
    m.visible = true;
    m.position.set(x, y, this.side + (flat ? 0 : 0.18 * this.front));
    m.scale.setScalar(size);
    m.rotation.set(flat ? -Math.PI / 2 : 0, 0, 0);
    m.material.depthTest = flat;
    u.color.value.set(color).multiplyScalar(power);
    u.mode.value = mode; u.t.value = 0; u.seed.value = rand(0, 6);
    m.userData = { age: 0, life, flat };
  }

  puff(x, y, n = 3, size = 0.35, color = 0xffffff) {
    for (let i = 0; i < n; i++) {
      const s = this.puffs[this.nextPuff++ % this.puffs.length];
      s.visible = true;
      s.position.set(x + rand(-0.1, 0.1), y + 0.05, rand(-0.1, 0.2));
      s.material.color.set(color);
      s.userData = { age: 0, life: rand(0.4, 0.7), size, vx: rand(-0.8, 0.8), vy: rand(0.1, 0.45) };
    }
  }

  party(winner) {
    const colors = [winner ? 0x4d7dff : 0xff5a3c, 0xffffff, 0xffc62e];
    this.confetti.forEach((p, i) => {
      Object.assign(p, { life: 6, x: rand(-4, 4), y: rand(3.4, 7.5), z: rand(-2.2, 1.6), vy: rand(-1.7, -0.9), a: rand(0, 6), w: rand(3, 9), s: rand(0.7, 1.3) });
      this.confettiMesh.setColorAt(i, new THREE.Color(colors[i % 3]));
    });
    this.confettiMesh.instanceColor.needsUpdate = true;
  }

  word(text, x, y, color, scale = 1) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), font = '900 92px "Microsoft JhengHei UI", "PingFang TC", "Noto Sans TC", sans-serif';
    g.font = font;
    c.width = Math.ceil(g.measureText(text).width) + 56; c.height = 136;
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 30; g.strokeStyle = 'rgba(8,9,14,.92)'; g.strokeText(text, c.width / 2, 70);
    g.fillStyle = '#fff'; g.fillText(text, c.width / 2, 70);
    g.globalCompositeOperation = 'source-atop';
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, color, toneMapped: false }));
    s.position.set(x, y, this.side + 0.4 * this.front);
    s.renderOrder = 10;
    s.userData = { age: 0, h: scale, ratio: c.width / c.height };
    this.group.add(s);
    this.words.push(s);
    if (this.words.length > 5) this.dropWord(this.words.shift());
  }

  dropWord(s) { this.group.remove(s); s.material.map.dispose(); s.material.dispose(); }

  update(dt) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), d = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
    this.sparks.forEach((k, i) => {
      if (k.life <= 0) { m.makeScale(0, 0, 0); this.sparkMesh.setMatrixAt(i, m); return; }
      k.life -= dt;
      const drag = Math.exp(-(k.drops ? 1 : 3.2) * dt);
      k.vx *= drag; k.vy = k.vy * drag - k.gravity * dt; k.vz *= drag;
      k.x += k.vx * dt; k.y += k.vy * dt; k.z += k.vz * dt;
      const v = Math.hypot(k.vx, k.vy, k.vz), f = Math.max(0, k.life / k.max);
      q.setFromUnitVectors(X, d.set(k.vx, k.vy, k.vz).normalize());
      s.set(k.drops ? k.size * 1.6 : Math.max(k.size, v * 0.045), k.size * f, k.size * f);
      this.sparkMesh.setMatrixAt(i, m.compose(p.set(k.x, k.y, k.z), q, s));
    });
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    const e = new THREE.Euler();
    this.confettiMesh.visible = this.confetti[0].life > 0;
    if (this.confettiMesh.visible) {
      this.confetti.forEach((k, i) => {
        k.life -= dt; k.a += k.w * dt;
        k.y = Math.max(0.02, k.y + k.vy * dt);
        if (k.y > 0.03) k.x += Math.sin(k.a * 0.6) * 0.5 * dt; else k.w = 0;
        this.confettiMesh.setMatrixAt(i, m.compose(p.set(k.x, k.y, k.z), q.setFromEuler(k.y > 0.03 ? e.set(k.a, k.a * 0.7, 0) : e.set(-1.57, 0, k.a)), s.setScalar(k.s)));
      });
      this.confettiMesh.instanceMatrix.needsUpdate = true;
    }

    for (const f of this.flares) {
      if (!f.visible) continue;
      const u = f.userData;
      u.age += dt;
      const t = u.age / u.life;
      f.material.uniforms.t.value = 1 - (1 - Math.min(1, t)) ** 2;
      if (!u.flat) f.quaternion.copy(this.camera.quaternion);
      if (t >= 1) f.visible = false;
    }
    for (const f of this.puffs) {
      if (!f.visible) continue;
      const u = f.userData;
      u.age += dt;
      const t = u.age / u.life;
      f.position.x += u.vx * dt * (1 - t); f.position.y += u.vy * dt;
      f.scale.setScalar(u.size * (0.5 + t));
      f.material.opacity = 0.5 * (1 - t);
      if (t >= 1) f.visible = false;
    }
    this.words = this.words.filter((w) => {
      const u = w.userData;
      u.age += dt;
      const pop = u.age < 0.09 ? 0.4 + (u.age / 0.09) * 0.95 : 1 + 0.35 * Math.exp(-(u.age - 0.09) * 18); // 先放大再回彈
      w.scale.set(u.h * u.ratio * pop, u.h * pop, 1);
      w.position.y += dt * u.h * 0.7 * Math.exp(-u.age * 3);
      w.material.opacity = Math.min(1, (0.95 - u.age) * 5);
      if (u.age < 0.95) return true;
      this.dropWord(w);
      return false;
    });
  }
}
