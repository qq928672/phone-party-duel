// 電子飛鏢機的 COUNT-UP:輪流投,每人每輪三鏢,五輪總分高者勝。外紅心 25、正中 50。準心會隨手晃動,穩住的瞬間放開最準。
export const BOARD = { r: 0.86, y: 1.5 }; // 鏢靶刻意放大,客廳另一頭也看得清楚
export const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
// 各環外緣,占鏢靶計分區半徑的比例(依正規鏢靶尺寸換算)
export const RINGS = { bull: 0.04, outer: 0.094, tripleIn: 0.582, tripleOut: 0.629, doubleIn: 0.953, double: 1 };
export const PLAY = 0.78; // 計分區占整個鏢靶的比例,外圈是數字
const ROUNDS = 5, DARTS = 3, FLY = 0.24, LIMIT = 15;
const AIM = 1.7, EDGE = 1.12; // 手指滑到底的移動量、準心能到的最外緣

/** x,y 以計分區半徑為 1。short 是飛鏢機上的簡寫,seg 是要亮起來的那一格。 */
export function scoreAt(x, y) {
  const d = Math.hypot(x, y);
  if (d > RINGS.double) return { points: 0, label: '脫靶', short: 'OUT', kind: 'miss', seg: null };
  if (d <= RINGS.bull) return { points: 50, label: '紅心 50', short: 'BULL', kind: 'big', seg: { i: -1, r0: 0, r1: RINGS.outer } };
  if (d <= RINGS.outer) return { points: 25, label: '外紅心 25', short: '25', kind: 'good', seg: { i: -1, r0: 0, r1: RINGS.outer } };
  const i = Math.floor(((Math.atan2(x, y) / (Math.PI * 2)) * 20 + 20.5) % 20), n = SECTORS[i];
  if (d > RINGS.tripleIn && d <= RINGS.tripleOut) return { points: n * 3, label: `三倍 ${n * 3}`, short: `T${n}`, kind: 'big', seg: { i, r0: RINGS.tripleIn, r1: RINGS.tripleOut } };
  if (d > RINGS.doubleIn) return { points: n * 2, label: `兩倍 ${n * 2}`, short: `D${n}`, kind: 'good', seg: { i, r0: RINGS.doubleIn, r1: 1 } };
  const inner = d < RINGS.tripleIn;
  return { points: n, label: String(n), short: String(n), kind: 'plain', seg: { i, r0: inner ? RINGS.outer : RINGS.tripleOut, r1: inner ? RINGS.tripleIn : RINGS.doubleIn } };
}

/** 一輪三鏢的獎項,飛鏢機會跳動畫的那種。 */
export function award(darts) {
  const sum = darts.reduce((n, d) => n + d.points, 0);
  if (sum === 180) return '180 滿分!';
  if (darts.every((d) => d.seg?.i === -1)) return '三紅心!';
  if (sum >= 100) return `${sum} 破百!`;
  return sum >= 60 ? `${sum} 分,漂亮!` : '';
}

/** 手晃幅度:剛按下時大,約一秒最穩,撐太久會開始抖。 */
export const sway = (t) => STEADY + 0.24 * Math.exp(-t * 3.2) + Math.min(0.2, Math.max(0, t - 2.6) * 0.07);
export const STEADY = 0.1; // 最穩時仍會晃這麼多:要看準心晃到目標上的瞬間放開

export class Darts {
  constructor(rng = Math.random) {
    this.id = 'darts';
    this.layout = 'aim';
    this.rng = rng;
    this.score = [0, 0];
    this.winner = null;
    this.events = [];
    this.round = 1;
    this.first = 0;
    this.rounds = ROUNDS;
    this.limit = LIMIT;
    this.range = AIM;
    this.log = [[], []]; // 每位選手每一輪的三鏢,給左右計分螢幕
    this.players = [0, 1].map(() => ({ x: 0, y: 0, hold: 0, holding: false, thrown: 9 }));
    this.begin(0);
  }

  begin(slot) {
    this.turn = slot;
    this.darts = [];
    this.log[slot][this.round - 1] = this.darts; // 同一個陣列,投了就會更新
    this.sum = 0;
    this.clock = LIMIT;
    this.flying = null;
    this.timer = 0;
    this.phase = this.rng() * 10;
    this.ready();
  }

  /** 每一鏢的準心都從隨機位置開始,紅心得自己拖過去瞄。 */
  ready() {
    const a = this.rng() * Math.PI * 2, r = 0.36 + this.rng() * 0.16, ox = Math.cos(a) * r, oy = Math.sin(a) * r;
    this.state = 'aim';
    this.clock = LIMIT;
    Object.assign(this.players[this.turn], { x: ox, y: oy, ox, oy, hold: 0, holding: false });
  }

  /** 目前準心位置(含晃動)。 */
  aim() {
    const p = this.players[this.turn], a = sway(p.hold), t = this.phase + p.hold * 1.6;
    return { x: p.x + Math.sin(t * 1.9) * a, y: p.y + Math.cos(t * 1.37 + 1) * a, spread: a };
  }

  input(slot, d) {
    if (slot !== this.turn || this.state !== 'aim') return;
    const p = this.players[slot];
    if (d.k === 'aim') {
      if (!p.holding) { p.holding = true; p.hold = 0; }
      p.x = Math.max(-EDGE, Math.min(EDGE, p.ox + d.x * AIM));
      p.y = Math.max(-EDGE, Math.min(EDGE, p.oy + d.y * AIM));
    } else if (d.k === 'throw' && p.holding) this.release(slot);
    else if (d.k === 'hold' && !d.on) p.holding = false; // 斷線或取消
  }

  release(slot) {
    const { x, y } = this.aim(), jitter = () => (this.rng() - 0.5) * 0.05;
    this.flying = { x: x + jitter(), y: y + jitter(), t: 0 };
    this.state = 'fly';
    const p = this.players[slot];
    p.holding = false;
    p.thrown = 0;
    this.events.push({ e: 'throw', slot });
  }

  step(dt) {
    for (const p of this.players) { p.thrown += dt; if (p.holding) p.hold += dt; }
    if (this.state === 'aim') {
      this.clock -= dt;
      if (this.clock <= 0) this.release(this.turn); // 太久不投就自動射出
    } else if (this.state === 'fly') {
      this.flying.t += dt / FLY;
      if (this.flying.t >= 1) this.land();
    } else {
      this.timer -= dt;
      if (this.timer > 0) return;
      if (this.darts.length < DARTS) this.ready();
      else this.next();
    }
  }

  land() {
    const { x, y } = this.flying, hit = scoreAt(x, y), slot = this.turn;
    this.flying = null;
    this.darts.push({ x, y, ...hit });
    this.sum += hit.points;
    this.score[slot] += hit.points;
    const last = this.darts.length === DARTS;
    this.state = 'show';
    this.timer = last ? 1.9 : 0.75;
    const k = BOARD.r * PLAY;
    this.events.push({ e: 'stick', slot, x: x * k, z: BOARD.y + y * k, kind: hit.kind, seg: hit.seg, text: hit.label });
    const text = last && award(this.darts);
    if (text) this.events.push({ e: 'award', slot, x: 0, z: BOARD.y, text });
  }

  next() {
    if (this.turn === this.first) return this.begin(1 - this.first);
    // 同分就加賽一輪
    if (this.round >= ROUNDS && this.score[0] !== this.score[1]) this.winner = this.score[0] > this.score[1] ? 0 : 1;
    else { this.round++; this.begin(this.first); }
  }

  prompt(slot) {
    if (slot !== this.turn) return '輪到對手,等一下';
    if (this.state === 'aim') return `輪到你,第 ${this.darts.length + 1} 鏢`;
    return this.darts.length === DARTS ? `這輪 ${this.sum} 分` : '看大螢幕';
  }
}
