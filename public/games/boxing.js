// 拳擊:左右拇指 = 左右拳。直拳怕防禦與後仰,腹拳破防禦與後仰,上鉤拳重但慢。
const ROUND = 60;
const NEED = 2;
export const MOVES = {
  jab: { up: 0.11, rec: 0.17, dmg: 5, cost: 7, zone: 'head' },
  cross: { up: 0.18, rec: 0.25, dmg: 9, cost: 13, zone: 'head' },
  body: { up: 0.2, rec: 0.27, dmg: 7, cost: 12, zone: 'body' },
  upper: { up: 0.36, rec: 0.42, dmg: 17, cost: 24, zone: 'head' },
};
const DODGE = { on: 0.04, off: 0.36, end: 0.52, cost: 10 };
const BUFFER = 0.2;

export class Boxing {
  constructor() {
    this.id = 'boxing';
    this.layout = 'fists';
    this.score = [0, 0];
    this.winner = null;
    this.events = [];
    this.round = 0;
    this.players = [0, 1].map(() => ({ held: { l: false, r: false } }));
    this.startRound();
  }

  side(slot) { return slot ? 1 : -1; }

  startRound() {
    this.round++;
    this.state = 'intro';
    this.timer = 1.6;
    this.clock = ROUND;
    this.overtime = false;
    for (const p of this.players) {
      Object.assign(p, { hp: 100, st: 100, act: null, dodge: 0, stun: 0, counter: 0, rest: 0, queue: null, queued: 0, down: false, recoil: 0 });
    }
    this.events.push({ e: 'round', n: this.round });
  }

  guarding(p) {
    return (p.held.l || p.held.r) && !p.act && !p.dodge && p.stun <= 0 && !p.down;
  }

  input(slot, d) {
    const p = this.players[slot];
    if (d.k === 'hold') { p.held[d.pad === 'l' ? 'l' : 'r'] = d.on; return; }
    if (d.k !== 'gesture' || this.state !== 'fight') return;
    const hand = d.pad === 'l' ? 'l' : 'r';
    const back = slot ? 'right' : 'left'; // 往自己這側滑 = 後仰
    p.queue = d.g === back ? { dodge: true }
      : { hand, kind: d.g === 'up' ? 'upper' : d.g === 'down' ? 'body' : hand === 'l' ? 'jab' : 'cross' };
    p.queued = BUFFER;
  }

  begin(p) {
    const q = p.queue;
    p.queue = null;
    p.rest = 0.35;
    if (q.dodge) {
      p.dodge = 1e-6;
      p.st = Math.max(0, p.st - DODGE.cost);
      return;
    }
    const m = MOVES[q.kind];
    const tired = p.st < m.cost; // 沒體力:又慢又輕
    p.st = Math.max(0, p.st - m.cost);
    p.act = { ...q, t: 0, up: m.up * (tired ? 1.5 : 1), rec: m.rec, tired, landed: false };
  }

  strike(slot) {
    const a = this.players[slot], v = this.players[1 - slot], act = a.act, m = MOVES[act.kind];
    const s = this.side(slot);
    const at = { slot, x: -s * 0.42, z: m.zone === 'head' ? 1.55 : 1.1 };
    if (m.zone === 'head' && v.dodge > DODGE.on && v.dodge < DODGE.off) {
      v.counter = 0.7;
      act.rec += 0.12;
      this.events.push({ e: 'whiff', ...at, text: '閃過!' });
      return false;
    }
    let dmg = m.dmg * (act.tired ? 0.5 : 1);
    if (m.zone === 'head' && this.guarding(v)) {
      if (act.kind !== 'upper') {
        v.hp = Math.max(1, v.hp - dmg * 0.12); // 防禦中不會被磨死
        v.st = Math.max(0, v.st - dmg * 0.8);
        act.rec += 0.1;
        this.events.push({ e: 'block', ...at, text: '擋下' });
        return false;
      }
      dmg *= 0.6;
    }
    const counter = a.counter > 0;
    if (counter) { dmg *= 1.7; a.counter = 0; }
    v.hp = Math.max(0, v.hp - dmg);
    if (act.kind === 'body') v.st = Math.max(0, v.st - 14);
    v.stun = act.kind === 'upper' ? 0.45 : 0.2;
    v.recoil = 1;
    v.act = null;
    v.dodge = 0;
    v.queue = null;
    const big = dmg >= 13;
    this.events.push({ e: big ? 'smash' : 'punch', ...at, text: counter ? '反擊!' : act.kind === 'upper' ? '上鉤拳!' : '' });
    return true;
  }

  step(dt) {
    this.timer -= dt;
    if (this.state === 'intro') {
      if (this.timer <= 0) { this.state = 'fight'; this.events.push({ e: 'fight' }); }
      return;
    }
    for (const p of this.players) p.recoil *= Math.exp(-7 * dt);
    if (this.state === 'end') {
      if (this.timer > 0) return;
      const w = this.score.findIndex((n) => n >= NEED);
      if (w >= 0) this.winner = w; else this.startRound();
      return;
    }

    this.clock = Math.max(0, this.clock - dt);
    const striking = [];
    this.players.forEach((p, slot) => {
      p.stun -= dt;
      p.counter -= dt;
      p.rest -= dt;
      p.queued -= dt;
      if (p.queued <= 0) p.queue = null;
      if (p.rest <= 0) p.st = Math.min(100, p.st + (this.guarding(p) ? 14 : 26) * dt);
      if (p.dodge) {
        p.dodge += dt;
        if (p.dodge >= DODGE.end || (p.counter > 0 && p.queue && p.dodge > DODGE.off)) p.dodge = 0;
      }
      if (p.act) {
        p.act.t += dt;
        if (!p.act.landed && p.act.t >= p.act.up) { p.act.landed = true; striking.push(slot); }
        if (p.act.t >= p.act.up + p.act.rec) p.act = null;
      }
      if (p.queue && !p.act && !p.dodge && p.stun <= 0) this.begin(p);
    });
    // 同一刻出拳就互毆,不因玩家編號偏袒誰
    const acts = striking.map((slot) => this.players[slot].act);
    const wasHit = striking.map((slot, i) => { this.players[slot].act = acts[i]; return this.strike(slot); });
    striking.forEach((slot, i) => { if (wasHit[i]) this.players[1 - slot].act = null; });

    const [a, b] = this.players;
    if (a.hp <= 0 || b.hp <= 0) return this.endRound(a.hp > 0 ? 0 : b.hp > 0 ? 1 : null, true);
    if (this.overtime && Math.abs(a.hp - b.hp) > 0.01) return this.endRound(a.hp > b.hp ? 0 : 1, false);
    if (this.clock <= 0 && !this.overtime) {
      if (Math.abs(a.hp - b.hp) > 0.01) return this.endRound(a.hp > b.hp ? 0 : 1, false);
      this.overtime = true; // 平手:下一拳定勝負
      this.events.push({ e: 'overtime' });
    }
  }

  endRound(winner, ko) {
    this.state = 'end';
    this.timer = 2.6;
    for (const p of this.players) { p.down = p.hp <= 0; p.act = null; p.dodge = 0; }
    if (winner !== null) this.score[winner]++;
    this.result = { winner, ko };
    this.events.push({ slot: winner, e: ko ? 'ko' : winner === null ? 'tie' : 'time' });
    if (winner !== null) this.events.push({ e: 'point', slot: winner });
  }

  prompt() {
    if (this.state === 'intro') return `第 ${this.round} 回合`;
    return this.overtime ? '平手!下一拳定勝負' : '往上滑出拳,按住防禦';
  }
}
