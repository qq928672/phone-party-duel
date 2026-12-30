// 桌球:球拍左右移動去接球,碰到球就打回去。單位為公尺,x 左右(球桌長邊), z 高度, w 橫向(球桌短邊)。
export const TABLE = { half: 1.37, h: 0.76, net: 0.16 };
const G = 7;
const TARGET = 7;
const PERFECT = 0.07, GOOD = 0.17, REACH = 0.25; // 球離拍面中心的橫向距離
const LATE = 0.1; // 球到了之後,還來得及補接的秒數
const FOLLOW = 25; // 球拍跟上手指的速率
const FLICK = 2.2; // 手指往前滑超過這個速度算用力
export const RANGE = 0.6; // 球拍左右能移動的範圍
const WIDE = 0.42; // 球最偏會飛到哪

// bounce: 落點距網, t1: 飛行時間, contact: 對手擊球點 x, t2: 彈起到擊球點的時間, zc: 擊球點高度
const SHOTS = {
  drive: { bounce: 1.0, t1: 0.5, contact: 1.62, t2: 0.36, zc: 1.02 },
  lob: { bounce: 1.1, t1: 0.95, contact: 1.75, t2: 0.52, zc: 1.45 },
  drop: { bounce: 0.42, t1: 0.52, contact: 0.95, t2: 0.42, zc: 0.95 },
  smash: { bounce: 1.05, t1: 0.3, contact: 1.9, t2: 0.3, zc: 1.08 },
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
const clamp = (n, m) => Math.max(-m, Math.min(m, n));
const at = (s, t) => ({ x: s.x0 + s.vx * t, z: s.z0 + s.vz * t - (s.g * t * t) / 2 });

export class PingPong {
  constructor() {
    this.id = 'pingpong';
    this.layout = 'paddle';
    this.score = [0, 0];
    this.winner = null;
    this.events = [];
    this.players = [0, 1].map((s) => ({ x: s ? 1.95 : -1.95, w: 0, tw: 0, f: 0, tf: 0, hot: 0, soft: 0, swing: 9, kind: 'drive', next: null }));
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

  /** aim: x 球拍的橫向位置, y 手指前後(只看速度)。手勢:上 = 下一拍高球, 下 = 短球;發球時任何手勢都會發。 */
  input(slot, d) {
    const p = this.players[slot];
    if (d.k === 'aim') {
      p.tw = d.x * RANGE;
      if (Math.abs(d.y - p.tf) > 0.5) p.f = d.y; // 手指換地方放,不算揮
      p.tf = d.y;
    } else if (d.k === 'gesture') {
      const kind = d.g === 'up' ? 'lob' : d.g === 'down' ? 'drop' : null;
      if (this.state === 'serve' && slot === this.server) this.serve(slot, kind ?? 'drive');
      else p.next = kind;
    }
  }

  /** 剛剛有往前快滑:碰到球前一小段時間內都算,不必剛好同時。 */
  flick(p) { return p.hot > 0; }

  /** 剛剛有往後拉:輕輕放短球。 */
  pull(p) { return p.soft > 0 && p.hot <= 0; }

  /** 球到了:拍子在那裡就打回去。 */
  meet(slot) {
    const p = this.players[slot], { path } = this, ball = this.ball(), off = ball.w - p.tw, d = Math.abs(off);
    if (path.t < path.tc || path.missed) return;
    if (path.t > path.tc + LATE || this.passed(slot)) {
      path.missed = true;
      this.events.push({ e: 'whiff', slot, x: p.x, z: 1.6, w: p.w, text: '沒接到' });
      return;
    }
    if (d > REACH) return;
    const perfect = d <= PERFECT, hard = this.flick(p), want = p.next ?? (this.pull(p) ? 'drop' : null);
    let kind = want ?? 'drive';
    if (!want && ball.z > 1.2) kind = 'smash'; // 球高就自動殺
    if (d > GOOD) kind = 'pop';
    p.kind = kind;
    p.next = null;
    p.swing = 0;
    this.rally++;
    this.shoot(slot, ball, kind, (perfect ? 1.08 : 1) * (hard ? 1.15 : 1), [], kind === 'drop' ? clamp(this.place(p, off) * 1.4, WIDE * 1.25) : this.place(p, off)); // 短球角度開,逼對手跑
    const text = kind === 'smash' ? '殺球!' : kind === 'pop' ? '擦到邊' : hard ? '強力!' : kind === 'drop' ? '短球' : perfect ? '完美' : '';
    this.events.push({ e: kind === 'smash' ? 'smash' : 'hit', slot, x: ball.x, z: ball.z, w: ball.w, perfect: perfect || hard, text });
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

  /** 往哪邊揮,球就往哪邊去;沒特別揮時落點左右變化(照來回數算,手機和大螢幕結果才會一樣)。 */
  place(p, off) {
    const aim = off * 0.6 + (p.tw - p.w) * FOLLOW * 0.3, free = 1 - Math.min(1, Math.abs(aim) / 0.15);
    return clamp(p.tw * 0.3 + aim + Math.sin((this.rally + this.score[0] * 3 + this.score[1] * 5) * 2.3 + 1) * 0.3 * free, WIDE);
  }

  serve(slot, kind) {
    const s = this.side(slot), p = this.players[slot], w = clamp(p.tw, WIDE);
    const own = segment(s * 1.62, 1.08, s * 0.95, TABLE.h, 0.24);
    p.kind = kind;
    p.swing = 0;
    this.shoot(slot, { x: s * 0.95, z: TABLE.h, w }, kind, 1, [own], this.place(p, 0));
    this.state = 'rally';
    this.events.push({ e: 'hit', slot, x: s * 1.62, z: 1.08, w, text: '' });
  }

  /** to: 球到對手擊球點時的橫向位置。 */
  shoot(slot, from, kind, boost, lead = [], to = 0) {
    const o = -this.side(slot);
    const s = SHOTS[kind];
    const speed = Math.min(1.45, 1 + this.rally * 0.02) * boost; // 來回越久越快
    const hop = kind === 'lob' || kind === 'pop' ? 1 : speed;
    const segs = [
      ...lead,
      segment(from.x, from.z, o * s.bounce, TABLE.h, s.t1 / hop),
      segment(o * s.bounce, TABLE.h, o * s.contact, s.zc, s.t2 / hop),
    ];
    this.path = { segs, shooter: slot, t: 0, tc: segs.reduce((a, b) => a + b.T, 0), contact: o * s.contact, zc: s.zc, wa: from.w ?? 0, wb: to, bounced: 0, missed: false };
  }

  ball() {
    if (!this.path) {
      const s = this.side(this.server);
      return { x: s * 1.62, z: 1.02 + Math.abs(Math.sin(this.timer * 3)) * 0.12, w: clamp(this.players[this.server].w, WIDE) };
    }
    const { segs, wa, wb, tc } = this.path;
    let { t } = this.path;
    const w = wa + ((wb - wa) * t) / tc;
    for (let i = 0; i < segs.length - 1; i++) {
      if (t < segs[i].T) return { ...at(segs[i], t), w };
      t -= segs[i].T;
    }
    return { ...at(segs.at(-1), t), w };
  }

  step(dt) {
    for (const [slot, p] of this.players.entries()) {
      p.swing += dt;
      const k = 1 - Math.exp(-FOLLOW * dt);
      p.w += (p.tw - p.w) * k;
      const push = (p.tf - p.f) * FOLLOW;
      p.hot = push > FLICK ? 0.2 : p.hot - dt;
      p.soft = push < -FLICK ? 0.2 : p.soft - dt;
      p.f += (p.tf - p.f) * k;
      p.x += (this.stance(slot) - p.x) * (1 - Math.exp(-9 * dt));
    }
    this.timer -= dt;
    if (this.state === 'serve') {
      if (this.timer <= 0 || (this.timer < 7.4 && this.flick(this.players[this.server]))) this.serve(this.server, 'drive');
      return;
    }
    if (this.path) this.moveBall(dt);
    if (this.state === 'rally') this.meet(1 - this.path.shooter);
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
        this.events.push({ e: 'bounce', x: path.segs[i + 1].x0, z: TABLE.h, w: this.ball().w });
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
    if (this.state === 'serve') return slot === this.server ? '點一下畫面發球' : '對手發球,準備';
    return '把球拍移到圈圈上';
  }
}
