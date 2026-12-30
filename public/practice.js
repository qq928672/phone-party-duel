// 開打前的基礎練習:在手機上自己跑一場只有陪練員的比賽,一次教一個動作。不碰畫面與網路,方便測試。
import { GAMES } from './match.js';

// text: 教學文字, hint: 手指示範動畫, goal: 要成功幾次, serve: 由自己發球, want: 這一步要做的事
export const STEPS = {
  pingpong: [
    { text: '點一下畫面,發球', hint: 'tap', goal: 1, serve: true },
    { text: '手指左右滑,把球拍移到圈圈上', hint: 'side', goal: 3, want: 'any' },
    { text: '球碰到拍子時往旁邊滑,\n球就往那邊飛', hint: 'side', goal: 2, want: 'side' },
    { text: '圈圈合上時往前快滑:強力球', hint: 'up', goal: 2, want: 'hard' },
    { text: '圈圈合上時往後拉:短球', hint: 'down', goal: 2, want: 'drop' },
  ],
  badminton: [
    { text: '往上滑一下,發球', hint: 'up', goal: 1, serve: true },
    { text: '球飛過來時往上滑:高遠球', hint: 'up', goal: 2, want: 'up' },
    { text: '球飛過來時往下滑:殺球', hint: 'down', goal: 2, want: 'down' },
    { text: '球飛過來時往旁邊滑:平快球', hint: 'side', goal: 1, want: 'tap' },
  ],
  boxing: [
    { text: '左半邊往上滑:左拳\n右半邊往上滑:右拳', hint: 'up', goal: 4, want: 'straight' },
    { text: '按住不動:防禦', hint: 'hold', goal: 2, want: 'block' },
    { text: '往下滑:打肚子', hint: 'down', goal: 2, want: 'body' },
    { text: '往旁邊滑:閃躲', hint: 'side', goal: 2, want: 'dodge' },
    { text: '先按住,再往上滑:重拳', hint: 'charge', goal: 1, want: 'upper' },
  ],
};
const SLOW = 0.8; // 練習時球慢一點
const REST = 0.9; // 完成一步後停一下再教下一個

export class Practice {
  constructor(id, slot) {
    this.id = id;
    this.slot = slot;
    this.foe = 1 - slot;
    this.steps = STEPS[id];
    this.game = GAMES[id].make();
    this.at = 0;
    this.count = 0;
    this.rest = 0;
    this.finished = false;
    this.time = 0;
    this.shots = 0; // 球路變化用
    this.fists = { l: 0, r: 0 };
    this.restart();
  }

  get step() { return this.steps[this.at]; }

  /** 給手機介面用,格式和 Match.phoneState 一樣。 */
  get phone() {
    const { game, slot } = this;
    return { phase: 'play', game: this.id, layout: game.layout, prompt: '基礎練習', score: null, turn: null, serving: game.state === 'serve' && game.server === slot };
  }

  input(d) { if (['aim', 'gesture', 'hold'].includes(d.k)) this.game.input(this.slot, d); }

  restart() {
    if (this.id !== 'boxing') this.game.startServe(this.step.serve ? this.slot : this.foe);
  }

  /** 前進一步,回傳這段時間發生的事件(給特效用)。 */
  tick(dt) {
    if (this.finished) return [];
    this.time += dt;
    const { game: g, slot } = this, me = g.players[slot], before = { act: me.act, dodge: me.dodge, hot: me.hot > 0, push: Math.abs((me.tw - me.w) * 25) };
    this[this.id]();
    g.step(dt * (this.id === 'boxing' ? 1 : SLOW));
    if (me.dodge && (!before.dodge || me.dodge < before.dodge)) this.score('dodge'); // 連續閃躲也各算一次
    const events = g.events.splice(0);
    for (const ev of events) this.judge(ev, before);
    g.winner = null;
    if (this.id !== 'boxing') g.score = [0, 0];
    if (this.rest > 0 && (this.rest -= dt) <= 0) this.next();
    return events;
  }

  judge(ev, before) {
    const { slot, foe, id, game: g } = this, me = g.players[slot];
    if (id === 'boxing') {
      if (ev.e === 'block' && ev.slot === foe) this.score('block');
      if (!['punch', 'smash', 'block'].includes(ev.e) || ev.slot !== slot) return;
      const act = before.act ?? me.act;
      if (act?.kind === 'body' || act?.kind === 'upper') return this.score(act.kind);
      if (act && this.fists[act.hand] < 2 && this.step.want === 'straight') { this.fists[act.hand]++; this.score('straight'); } // 兩手各兩拳
      return;
    }
    if (!['hit', 'smash'].includes(ev.e) || ev.slot !== slot) return;
    this.shots++;
    if (this.step.serve) return this.score();
    this.score('any');
    if (id === 'badminton') return this.score(me.gesture === 'left' || me.gesture === 'right' ? 'tap' : me.gesture);
    if (before.push > 0.4) this.score('side');
    if (before.hot) this.score('hard');
    if (me.kind === 'drop') this.score('drop');
  }

  score(what) {
    if (this.rest > 0 || this.step.want !== what) return;
    if (++this.count >= this.step.goal) this.rest = REST;
  }

  next() {
    this.rest = 0;
    this.count = 0;
    if (this.at + 1 >= this.steps.length) { this.finished = true; return; }
    const served = this.step.serve;
    this.at++;
    if (!served) this.restart(); // 剛發出去的球就讓它打完
  }

  // ---- 陪練員:每球都接得到,而且回得好打 ----
  rally() {
    const { game: g, slot, step } = this, want = step.serve ? slot : this.foe;
    if (g.state === 'point' && g.timer > 0.6) g.timer = 0.6;
    if (g.state === 'serve' && g.server !== want && !this.rest) g.startServe(want);
    if (g.state === 'serve' && g.server === slot) g.timer = Math.max(7, g.timer); // 等玩家發,不自動發
    return g.state === 'serve' && g.server === this.foe && g.timer < 7.2;
  }

  pingpong() {
    const { game: g, foe } = this, p = g.players[foe];
    if (this.rally()) { g.rally = this.shots++ % 6; g.serve(foe, 'drive'); }
    if (g.path && g.path.shooter !== foe) { p.tw = g.path.wb; p.next = 'drive'; }
    if (g.rally > 5) g.rally = 0;
  }

  badminton() {
    const { game: g, foe } = this;
    if (this.rally() || (g.reachable(foe) && g.players[foe].cd <= 0)) g.input(foe, { k: 'gesture', g: 'up' });
  }

  boxing() {
    const { game: g, foe, step } = this;
    if (g.state === 'intro') g.timer = Math.min(g.timer, 0.4);
    g.clock = 60;
    for (const p of g.players) { p.hp = 100; p.st = 100; }
    if (step.want !== 'block' && step.want !== 'dodge') return;
    if (this.time > (this.due ?? 0)) { // 陪練員慢慢出拳,讓玩家擋或閃
      if (this.due) g.input(foe, { k: 'gesture', pad: 'l', g: 'tap' });
      this.due = this.time + 1.3;
    }
  }
}
