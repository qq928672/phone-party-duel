// 羽球:自動跑位,滑一下就揮拍(早一點滑也行,球到了才揮),起跳與殺球自動判斷。單位為公尺,側視圖 (x 左右, z 高度)。
export const COURT = { half: 4.5, net: 1.55 };
const TARGET = 7;
const G = 9, VT = 6, DRAG = G / (VT * VT); // 羽球阻力大,終端速度低
const RUN = 4.8, JUMP = 4.3, FALL = 11;
const REACH = 1.05, SWING_ON = 0.22, SWING_CD = 0.36;
const EARLY = 0.8; // 提早滑的寬限:先記著,球進到打得到的範圍才揮
const BEHIND = 0.3; // 球飛到身後超過這個距離就打不到
const STEP = 1 / 120;

function fly(b, dt) {
  const v = Math.hypot(b.vx, b.vz);
  b.vx -= DRAG * v * b.vx * dt;
  b.vz -= (G + DRAG * v * b.vz) * dt;
  b.x += b.vx * dt;
  b.z += b.vz * dt;
}

/** 模擬一次飛行,回傳落點與過網高度(朝 +x 方向打)。 */
function simulate(x, z, speed, angle) {
  const b = { x, z, vx: speed * Math.cos(angle), vz: speed * Math.sin(angle) };
  let netZ = x >= 0 ? Infinity : -Infinity;
  for (let i = 0; i < 1200 && b.z > 0; i++) {
    const px = b.x;
    fly(b, STEP);
    if (px < 0 && b.x >= 0) netZ = b.z;
  }
  return { x: b.x, netZ };
}

/** 給定仰角,用二分法找出會落在 target 的球速。 */
function speedFor(x, z, angle, target) {
  let lo = 1, hi = 60;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (simulate(x, z, mid, angle).x < target) lo = mid; else hi = mid;
  }
  return hi;
}

const rad = (deg) => (deg * Math.PI) / 180;

/** 算出一定過網且界內的球路(x 為負、朝 +x 打)。 */
export function solveShot(kind, x, z, boost = 1) {
  if (kind === 'smash') {
    for (let deg = -35; deg <= 8; deg += 1) {
      const speed = 25 * boost;
      const r = simulate(x, z, speed, rad(deg));
      if (r.netZ > COURT.net + 0.08) {
        if (r.x <= COURT.half - 0.1) return { speed, angle: rad(deg) };
        break;
      }
    }
    kind = 'drive'; // 角度不夠,殺不下去
  }
  const plan = {
    clear: { deg: 58, target: 4.1 },
    drive: { deg: 6, target: 3.3 },
    drop: { deg: 20, target: 0.95 },
    serve: { deg: 30, target: 1.9 },
  }[kind];
  for (let deg = plan.deg; deg <= 82; deg += 3) {
    const speed = speedFor(x, z, rad(deg), plan.target);
    const r = simulate(x, z, speed, rad(deg));
    if (r.netZ > COURT.net + 0.12 && Math.abs(r.x - plan.target) < 0.3) return { speed, angle: rad(deg) };
  }
  return { speed: speedFor(x, z, rad(65), 3.6), angle: rad(65) };
}

export class Badminton {
  constructor() {
    this.id = 'badminton';
    this.layout = 'swing';
    this.score = [0, 0];
    this.winner = null;
    this.events = [];
    this.players = [0, 1].map(() => ({ x: 0, y: 0, vy: 0, mx: 0, auto: true, swing: 9, kind: 'drive', gesture: 'tap', cd: 0, live: false, run: 0, want: null, wait: 0 }));
    this.startServe(0);
  }

  side(slot) { return slot ? 1 : -1; }

  startServe(slot) {
    this.state = 'serve';
    this.server = slot;
    this.timer = 8;
    this.last = null;
    this.landing = null;
    this.players.forEach((p, i) => {
      Object.assign(p, { x: this.side(i) * (i === slot ? 1.9 : 2.5), y: 0, vy: 0, live: false, want: null });
    });
    this.shuttle = { x: 0, z: 0, vx: 0, vz: 0 };
    this.holdShuttle();
  }

  holdShuttle() {
    const s = this.side(this.server);
    Object.assign(this.shuttle, { x: this.players[this.server].x - s * 0.5, z: 1.0, vx: 0, vz: 0 });
  }

  input(slot, d) {
    const p = this.players[slot];
    if (d.k === 'stick') { p.mx = d.x; p.auto = false; } // 電腦選手自己控制跑位
    if (d.k !== 'gesture' || p.cd > 0 || this.state === 'point') return;
    if (this.state === 'serve' && slot !== this.server) return;
    if (this.coming(slot) && !this.reachable(slot) && !this.jumpable(slot)) { p.want = d.g; p.wait = EARLY; return; }
    this.swing(slot, d.g);
  }

  /** 球正飛過來,還沒飛過頭。 */
  coming(slot) {
    const s = this.side(slot);
    return this.state === 'rally' && this.last !== slot && (this.shuttle.x - this.players[slot].x) * s < BEHIND;
  }

  /** 站著搆不到,跳起來打得到。 */
  jumpable(slot) {
    const p = this.players[slot], b = this.shuttle, up = b.z - p.y;
    return this.last !== slot && p.y === 0 && up > 2.35 && up < 3.7 && b.vz < 0 && Math.abs(b.x - p.x) < 1.1;
  }

  swing(slot, g) {
    const p = this.players[slot];
    p.want = null;
    p.early = false;
    p.cd = SWING_CD;
    p.swing = 0;
    p.gesture = g;
    p.kind = g === 'up' ? 'clear' : g === 'down' ? 'smash' : 'drive';
    if (this.state === 'serve') {
      this.state = 'rally';
      this.launch(slot, g === 'up' ? 'clear' : 'serve', 1);
      this.events.push({ e: 'hit', slot, x: this.shuttle.x, z: this.shuttle.z, text: '' });
    } else {
      p.live = true;
      if (g !== 'up' && this.jumpable(slot)) p.vy = JUMP; // 球在頭頂搆不到:自動起跳
    }
  }

  launch(slot, kind, boost) {
    const s = this.side(slot), b = this.shuttle;
    const shot = solveShot(kind, Math.min(-0.05, b.x * -s), b.z, boost);
    b.vx = -s * shot.speed * Math.cos(shot.angle);
    b.vz = shot.speed * Math.sin(shot.angle);
    this.last = slot;
    this.landing = -s * simulate(Math.min(-0.05, b.x * -s), b.z, shot.speed, shot.angle).x;
  }

  /** 自動跑位:球往這邊來就追落點,否則回中場。 */
  chase(p, slot) {
    const s = this.side(slot), mine = this.state === 'rally' && this.last !== slot;
    const gap = (mine ? this.landing + s * 0.2 : s * 2.3) - p.x;
    p.mx = Math.abs(gap) < 0.06 ? 0 : Math.max(-1, Math.min(1, gap * 5)) * (mine ? 0.92 : 0.7);
  }

  /** 現在揮拍打不打得到(大螢幕提示用)。 */
  reachable(slot) {
    const p = this.players[slot], b = this.shuttle, s = this.side(slot);
    return this.state === 'rally' && this.last !== slot && b.x * s > 0 && (b.x - p.x) * s < BEHIND && Math.hypot(b.x - (p.x - s * 0.3), b.z - (p.y + 1.5)) < REACH;
  }

  tryHit(slot) {
    const p = this.players[slot], b = this.shuttle, s = this.side(slot);
    if (this.last === slot || b.x * s < 0 || (b.x - p.x) * s > BEHIND) return; // 不能連擊,也不能過網擊球
    const dist = Math.hypot(b.x - (p.x - s * 0.3), b.z - (p.y + 1.5));
    if (dist > REACH) return;
    p.live = false;
    // 往上 = 高遠球,往下 = 小球;其他一律依球高自動選最合理的打法
    const kind = p.gesture === 'up' ? 'clear' : b.z > 1.95 ? 'smash' : p.gesture === 'down' ? 'drop' : b.z < 1.2 ? 'clear' : 'drive';
    const perfect = dist < 0.4;
    p.kind = kind;
    this.launch(slot, kind, (perfect ? 1.12 : 1) * (p.y > 0.2 ? 1.15 : 1));
    const text = kind === 'smash' ? (p.y > 0.2 ? '跳殺!' : '殺球!') : perfect ? '甜蜜點' : '';
    this.events.push({ e: kind === 'smash' ? 'smash' : 'hit', slot, x: b.x, z: b.z, perfect, text });
  }

  step(dt) {
    this.timer -= dt;
    this.players.forEach((p, slot) => {
      const s = this.side(slot);
      p.cd -= dt;
      p.swing += dt;
      if (!(this.state === 'serve' && slot === this.server)) {
        const before = p.x;
        if (p.auto) this.chase(p, slot);
        p.x += p.mx * RUN * dt;
        p.x = s * Math.min(5, Math.max(0.4, p.x * s));
        p.run += Math.abs(p.x - before);
      }
      if (p.vy || p.y > 0) {
        p.vy -= FALL * dt;
        p.y += p.vy * dt;
        if (p.y <= 0) { p.y = 0; p.vy = 0; }
      }
      if (p.want) { // 提早滑的:等球到了再揮
        p.wait -= dt;
        if (!this.coming(slot)) p.want = null;
        else if (this.reachable(slot) || (p.want !== 'up' && this.jumpable(slot)) || p.wait <= 0) { this.swing(slot, p.want); p.early = p.wait <= 0; }
      }
      if (p.live) {
        if (this.state === 'rally') this.tryHit(slot);
        if (p.live && p.swing > SWING_ON + (p.y > 0 ? 0.16 : 0)) {
          p.live = false;
          this.events.push({ e: 'whiff', slot, x: p.x, z: p.y + 2.1, text: p.early ? '太早了' : '' });
        }
      }
    });

    if (this.state === 'serve') {
      this.holdShuttle();
      if (this.timer <= 0) this.input(this.server, { k: 'gesture', g: 'tap' });
    } else if (this.state === 'rally') {
      const b = this.shuttle, px = b.x;
      fly(b, dt);
      if (px * b.x < 0 && b.z < COURT.net) { b.x = px; b.vx *= -0.1; }
      if (b.z <= 0.04) this.land();
    } else if (this.timer <= 0) {
      if (Math.max(...this.score) >= TARGET) this.winner = this.score[0] > this.score[1] ? 0 : 1;
      else this.startServe(this.server);
    }
  }

  land() {
    const b = this.shuttle;
    Object.assign(b, { z: 0.04, vx: 0, vz: 0 });
    const out = Math.abs(b.x) > COURT.half + 0.05;
    const winner = out ? 1 - this.last : b.x < 0 ? 1 : 0;
    this.score[winner]++;
    this.server = winner; // 得分者發球
    this.state = 'point';
    this.timer = 1.4;
    this.events.push({ e: 'bounce', x: b.x, z: 0 }, { e: 'point', slot: winner });
  }

  prompt(slot) {
    if (this.state === 'serve') return slot === this.server ? '換你發球,滑一下' : '對手發球,準備';
    return '球靠近時滑一下';
  }
}
