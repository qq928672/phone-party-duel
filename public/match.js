// 對戰流程:大廳 → 倒數 → 比賽 → 結果 → 大廳。不碰畫面與網路,方便測試。
import { PingPong } from './games/pingpong.js';
import { Badminton } from './games/badminton.js';
import { Boxing } from './games/boxing.js';
import { Bot, LEVELS } from './games/bots.js';

// 飛鏢暫時不開放:規則 (games/darts.js) 和畫面都還在,加回這張表和手機選單就能玩
export const GAMES = {
  pingpong: { name: '桌球', make: () => new PingPong(), rule: '先得 7 分', tip: '手指在手機上滑,把球拍移到圈圈上,碰到球就打回去' },
  badminton: { name: '羽球', make: () => new Badminton(), rule: '先得 7 分', tip: '會自動跑位。球靠近時在手機上滑一下:往上打高遠,往下殺球' },
  boxing: { name: '拳擊', make: () => new Boxing(), rule: '三回合兩勝', tip: '在手機左右半邊往上滑出拳,按住不動是防禦' },
};
const GESTURES = new Set(['tap', 'up', 'down', 'left', 'right']);
const unit = (n) => (Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0);

export class Match {
  constructor() {
    this.players = [null, null];
    this.gameId = 'pingpong';
    this.phase = 'lobby';
    this.game = null;
    this.timer = 0;
    this.result = null; // 上一場 { winner, game }
    this.events = [];
    this.bot = null; // 單人模式的電腦選手
  }

  get paused() {
    return this.phase !== 'lobby' && this.phase !== 'over' && this.players.some((p) => !p?.connected);
  }

  /** 單人模式:空位由電腦補上。真人入場時 setPlayer 會直接接手這個位子。 */
  setCpu(slot, level) {
    if (this.phase !== 'lobby' || !Object.hasOwn(LEVELS, level)) return;
    const p = this.players[slot];
    if (p?.connected && !p.cpu) return;
    this.players[slot] = { name: `電腦(${LEVELS[level].name})`, connected: true, ready: true, cpu: level };
    this.bot = new Bot(slot, Math.random, level);
  }

  setPlayer(slot, name, connected) {
    let p = this.players[slot];
    if (p?.cpu) {
      if (!connected) return;
      this.neutral(slot);
      this.bot = null;
      p = { connected: false, ready: false }; // 比賽中接手也要先倒數
      this.players[slot] = p;
    }
    this.players[slot] = { name, connected, ready: connected ? Boolean(p?.ready) : false };
    if (!connected) this.neutral(slot);
    // 比賽中斷線回來,先倒數再繼續,不要一回來就漏球
    if (connected && this.phase === 'play' && p && !p.connected && !this.paused) this.countdown();
  }

  neutral(slot) {
    if (!this.game) return;
    for (const pad of ['l', 'r']) this.game.input(slot, { k: 'hold', pad, on: false });
  }

  /** 手機送來的資料不可信,先整理成固定格式再交給遊戲。 */
  input(slot, d) {
    if (!d || typeof d !== 'object' || !this.players[slot]) return;
    if (this.phase === 'lobby') {
      if (d.k === 'pick') this.pick(d.game);
      if (d.k === 'cpu') this.setCpu(1 - slot, d.level);
      if (d.k === 'ready') this.players[slot].ready = Boolean(d.on);
      if (d.k === 'practice') Object.assign(this.players[slot], { practice: Boolean(d.on), ready: false }); // 練習在手機上自己跑,這裡只記狀態
      return;
    }
    if (!this.game || this.paused) return;
    const pad = d.pad === 'l' ? 'l' : 'r';
    if (d.k === 'aim') this.game.input(slot, { k: 'aim', x: unit(d.x), y: unit(d.y) });
    else if (d.k === 'throw' && this.phase === 'play') this.game.input(slot, { k: 'throw' });
    else if (d.k === 'hold') this.game.input(slot, { k: 'hold', pad, on: Boolean(d.on) });
    else if (d.k === 'gesture' && this.phase === 'play' && GESTURES.has(d.g)) this.game.input(slot, { k: 'gesture', pad, g: d.g });
  }

  pick(id) {
    if (this.phase !== 'lobby' || !Object.hasOwn(GAMES, id) || id === this.gameId) return;
    this.gameId = id;
    this.unready(); // 換項目要重新確認
  }

  unready() {
    for (const p of this.players) if (p) p.ready = Boolean(p.cpu);
  }

  countdown() {
    this.phase = 'countdown';
    this.timer = 3;
    this.events.push({ e: 'tick', n: 3 });
  }

  toLobby() {
    this.phase = 'lobby';
    this.game = null;
    this.unready();
  }

  step(dt) {
    if (this.phase === 'lobby') {
      if (this.players.every((p) => p?.connected && p.ready)) {
        this.game = GAMES[this.gameId].make();
        this.result = null;
        this.countdown();
      }
      return;
    }
    if (this.paused) return;
    if (this.phase === 'countdown') {
      const before = Math.ceil(this.timer);
      this.timer -= dt;
      if (Math.ceil(this.timer) !== before) this.events.push(this.timer > 0 ? { e: 'tick', n: Math.ceil(this.timer) } : { e: 'go' });
      if (this.timer <= 0) this.phase = 'play';
    } else if (this.phase === 'play') {
      this.bot?.step(this.game, dt);
      this.game.step(dt);
      this.events.push(...this.game.events.splice(0));
      if (this.game.winner !== null) {
        this.phase = 'over';
        this.timer = 4;
        this.result = { winner: this.game.winner, game: this.gameId, score: [...this.game.score] };
        this.events.push({ e: 'win', slot: this.game.winner, flawless: this.game.score[1 - this.game.winner] === 0 });
      }
    } else if (this.phase === 'over') {
      this.timer -= dt;
      if (this.timer <= 0) this.toLobby();
    }
  }

  /** 推播給某支手機的狀態;內容有變才需要送。 */
  phoneState(slot) {
    const me = this.players[slot], opp = this.players[1 - slot];
    return {
      phase: this.phase,
      paused: this.paused,
      game: this.gameId,
      layout: this.phase === 'lobby' ? 'lobby' : this.game.layout,
      ready: Boolean(me?.ready),
      opp: opp && { name: opp.name, connected: opp.connected, ready: opp.ready, practice: Boolean(opp.practice), cpu: opp.cpu ?? null },
      score: this.game ? [this.game.score[slot], this.game.score[1 - slot]] : null,
      count: this.phase === 'countdown' ? Math.max(1, Math.ceil(this.timer)) : 0,
      prompt: this.phase === 'play' ? this.game.prompt(slot) : '',
      serving: this.phase === 'play' && this.game.state === 'serve' && this.game.server === slot,
      turn: this.game?.turn === undefined ? null : this.game.turn === slot && this.game.state === 'aim', // 輪流制才有
      result: this.result && (this.result.winner === slot ? 'win' : 'lose'),
    };
  }
}

/** 給手機畫面用的比賽現況:純資料,數字留四位小數。 */
export function snapshot(match, at, events = []) {
  const { events: _, ...game } = match.game;
  const run = match.phase === 'play' && !match.paused;
  return JSON.parse(JSON.stringify({ at, run, id: match.game.id, game, events }, (k, v) => (typeof v !== 'number' ? v : Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : v > 0 ? 1e9 : -1e9)));
}
