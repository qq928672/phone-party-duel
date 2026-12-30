// 桌球:走位自動,比的是揮拍時機與球路。單位為公尺,側視圖 (x 左右, z 高度)。
export const TABLE = { half: 1.37, h: 0.76, net: 0.16 };
const G = 7;
const TARGET = 7;
const PERFECT = 0.05, GOOD = 0.12, OK = 0.19; // 與最佳擊球時刻的差距(秒)
const SWING_CD = 0.32;

// bounce: 落點距網, t1: 飛行時間, contact: 對手擊球點 x, t2: 彈起到擊球點的時間, zc: 擊球點高度
const SHOTS = {
  drive: { bounce: 1.0, t1: 0.44, contact: 1.62, t2: 0.32, zc: 1.02 },
  lob: { bounce: 1.1, t1: 0.95, contact: 1.75, t2: 0.52, zc: 1.45 },
  drop: { bounce: 0.42, t1: 0.52, contact: 0.95, t2: 0.42, zc: 0.95 },
  smash: { bounce: 1.05, t1: 0.21, contact: 2.0, t2: 0.25, zc: 1.08 },
  pop: { bounce: 0.8, t1: 0.8, contact: 1.35, t2: 0.52, zc: 1.4 },
};

/** 拋物線線段;若會掛網就加大重力(等於上旋),讓球剛好過網。 */
function segment(x0, z0, x1, z1, T) {
  let g = G;
  if (x0 * x1 < 0) {
    const t = (T * -x0) / (x1 - x0);
    const line = z0 + ((z1 - z0) * t) / T;
    const need = TABLE.h + TABLE.net + 0.07 - line;
    g = Math.max(G, (2 * need) / (t * (T - t)));
  }
  return { x0, z0, T, g, vx: (x1 - x0) / T, vz: (z1 - z0) / T + (g * T) / 2 };
}
const at = (s, t) => ({ x: s.x0 + s.vx * t, z: s.z0 + s.vz * t - (s.g * t * t) / 2 });

export class PingPong {
  constructor() {
    this.id = 'pingpong';
    this.layout = 'swing';
    this.score = [0, 0];
    this.winner = null;
    this.events = [];
    this.players = [0, 1].map((s) => ({ x: s ? 1.95 : -1.95, swing: 9, kind: 'drive', cd: 0 }));
    this.startServe(0);
  }

  side(slot) { return slot ? 1 : -1; }

  startServe(slot) {
    this.state = 'serve';
    this.server = slot;
    this.timer = 8; // 太久不發球就自動發
    this.path = null;
    this.rally = 0;
  }

  input(slot, d) {
    if (d.k === 'gesture') this.swing(slot, d.g);
  }

  swing(slot, g) {
    const p = this.players[slot];
    if (p.cd > 0 || this.state === 'point') return;
    if (this.state === 'serve' && slot !== this.server) return;
    p.cd = SWING_CD;
    p.swing = 0;
    const dir = g === 'up' ? 'lob' : g === 'down' ? 'drop' : 'drive';
    p.kind = dir;
    if (this.state === 'serve') return this.serve(slot, dir);

    const { path } = this;
    if (path.shooter === slot) return;
    const diff = path.t - path.tc;
    const early = Math.min(OK, path.segs.at(-1).T - 0.02); // 球彈起來之後才打得到
    if (diff < -early || diff > OK || this.passed(slot)) {
      this.events.push({ e: 'whiff', slot, x: p.x, z: 1.6, text: diff < 0 ? '太早' : '太晚' });
      return;
    }
    const err = Math.abs(diff);
    const ball = this.ball();
    let kind = dir;
    if (dir !== 'lob' && ball.z > 1.2) kind = 'smash'; // 球高就自動殺,不必記手勢
    if (err > GOOD) kind = 'pop';
    p.kind = kind;
    const perfect = err <= PERFECT;
    this.rally++;
    this.shoot(slot, ball, kind, perfect ? 1.12 : 1);
    const text = kind === 'smash' ? '殺球!' : perfect ? '完美' : kind === 'pop' ? (diff < 0 ? '早了點' : '晚了點') : '';
    this.events.push({ e: kind === 'smash' ? 'smash' : 'hit', slot, x: ball.x, z: ball.z, perfect, text });
  }

  /** 球已經飛過身體:再揮也打不到。 */
  passed(slot) {
    const s = this.side(slot);
    return this.path.t > this.path.tc && this.ball().x * s > this.players[slot].x * s;
  }

  /** 站位:擊球點後方,球越快站越遠;不會貼進桌子裡。 */
  stance(slot) {
    const s = this.side(slot), incoming = this.path && this.path.shooter !== slot && this.state !== 'serve';
    if (!incoming) return s * 1.95;
    const gap = Math.max(0.42, Math.min(0.66, Math.abs(this.path.segs.at(-1).vx) * 0.12));
    return s * Math.max(TABLE.half + 0.42, Math.abs(this.path.contact) + gap);
  }

  serve(slot, kind) {
    const s = this.side(slot);
    const own = segment(s * 1.62, 1.08, s * 0.95, TABLE.h, 0.24);
    this.shoot(slot, { x: s * 0.95, z: TABLE.h }, kind, 1, [own]);
    this.state = 'rally';
    this.events.push({ e: 'hit', slot, x: s * 1.62, z: 1.08, text: '' });
  }

  shoot(slot, from, kind, boost, lead = []) {
    const o = -this.side(slot);
    const s = SHOTS[kind];
    const speed = Math.min(1.6, 1 + this.rally * 0.03) * boost; // 來回越久越快
    const hop = kind === 'lob' || kind === 'pop' ? 1 : speed;
    const segs = [
      ...lead,
      segment(from.x, from.z, o * s.bounce, TABLE.h, s.t1 / hop),
      segment(o * s.bounce, TABLE.h, o * s.contact, s.zc, s.t2 / hop),
    ];
    this.path = { segs, shooter: slot, t: 0, tc: segs.reduce((a, b) => a + b.T, 0), contact: o * s.contact, bounced: 0 };
  }

  ball() {
    if (!this.path) {
      const s = this.side(this.server);
      return { x: s * 1.62, z: 1.02 + Math.abs(Math.sin(this.timer * 3)) * 0.12 };
    }
    let { t } = this.path;
    const { segs } = this.path;
    for (let i = 0; i < segs.length - 1; i++) {
      if (t < segs[i].T) return at(segs[i], t);
      t -= segs[i].T;
    }
    return at(segs.at(-1), t);
  }

  step(dt) {
    for (const [slot, p] of this.players.entries()) {
      p.cd -= dt;
      p.swing += dt;
      p.x += (this.stance(slot) - p.x) * (1 - Math.exp(-9 * dt));
    }
    this.timer -= dt;
    if (this.state === 'serve') {
      if (this.timer <= 0) this.swing(this.server, 'tap');
      return;
    }
    if (this.path) this.moveBall(dt);
    if (this.state === 'point' && this.timer <= 0) {
      if (Math.max(...this.score) >= TARGET) this.winner = this.score[0] > this.score[1] ? 0 : 1;
      else this.startServe(Math.floor((this.score[0] + this.score[1]) / 2) % 2); // 每兩分換發
    }
  }

  moveBall(dt) {
    const { path } = this;
    path.t += dt;
    let sum = 0;
    for (let i = 0; i < path.segs.length - 1; i++) {
      sum += path.segs[i].T;
      if (path.bounced === i && path.t >= sum) {
        path.bounced++;
        this.events.push({ e: 'bounce', x: path.segs[i + 1].x0, z: TABLE.h });
      }
    }
    if (path.t <= path.tc) return;
    const b = this.ball();
    const onTable = Math.abs(b.x) <= TABLE.half && b.z <= TABLE.h;
    if (this.state === 'rally' && (onTable || b.z <= 0.03 || Math.abs(b.x) > 3)) {
      this.score[path.shooter]++;
      this.state = 'point';
      this.timer = 1.4;
      this.events.push({ e: 'point', slot: path.shooter });
    }
    if (onTable || b.z <= 0.03) path.t -= dt; // 停在落地處
  }

  prompt(slot) {
    if (this.state === 'serve') return slot === this.server ? '換你發球,按「揮拍」' : '對手發球,準備';
    return '圈圈縮到球上就按';
  }
}
