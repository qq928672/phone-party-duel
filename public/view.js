// 手機上的個人比賽畫面:收大螢幕送來的現況,用同一套遊戲規則補出中間的畫格。
import { GAMES } from './match.js';
import { Stage } from './stage/stage.js';
import { Feel } from './feel.js';

const STEP = 1 / 120;

export class View {
  constructor(canvas, slot) {
    this.canvas = canvas;
    this.stage = new Stage(canvas, { lite: true, slot });
    this.feel = new Feel();
    this.game = null;
    this.at = 0;
    this.acc = 0;
    this.last = 0;
    this.heard = 0; // 上次收到現況的時間
  }

  async load() { await this.stage.load(); this.ready = true; }

  /** 收到現況:以大螢幕為準,再往前補到手機目前的時間點,網路忽快忽慢時才不會抖。 */
  push(d) {
    if (!Object.hasOwn(GAMES, d?.id)) return;
    if (this.game?.id !== d.id || this.at - d.at > 1.5) { this.game = GAMES[d.id].make(); this.stage.reset?.(); this.at = d.at; }
    Object.assign(this.game, d.game);
    this.keepHand();
    this.run = d.run;
    this.heard = performance.now();
    const ahead = this.at - d.at;
    if (d.run && ahead > 0 && ahead < 0.12) for (let i = Math.floor(ahead / STEP); i > 0; i--) this.game.step(STEP);
    else this.at = d.at;
    for (const ev of d.events) {
      if (ev.e === 'tick' || ev.e === 'go') continue;
      this.feel.event(ev, this.game);
      this.stage.event(ev, this.game);
    }
    this.game.events.length = 0; // 事件只聽大螢幕的
  }

  /** 自己的球拍以手指為準,不等大螢幕繞一圈回來。 */
  keepHand() {
    const { mine, slot } = this.stage;
    if (mine && this.game.id === 'pingpong') this.game.players[slot].tw = mine.w;
  }

  /** 基礎練習:比賽由手機自己跑,不靠大螢幕。 */
  drill(dt, now, area) {
    const { practice } = this;
    if (this.game !== practice.game) { this.game = practice.game; this.stage.reset(); this.acc = 0; }
    const sdt = this.feel.step(dt);
    this.keepHand();
    for (this.acc += sdt; this.acc >= STEP; this.acc -= STEP) {
      for (const ev of practice.tick(STEP)) { this.feel.event(ev, this.game, false); this.stage.event(ev, this.game); }
    }
    this.stage.draw(this.game, { dt, sdt, time: now / 1000, area });
  }

  clear() { if (this.game) { this.game = null; this.stage.reset(); } }

  draw(now, area) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.practice) return this.drill(dt, now, area);
    if (!this.game) return;
    const sdt = this.feel.step(dt);
    this.keepHand();
    if (this.run && now - this.heard < 400) { // 太久沒消息就停住等
      this.acc += sdt;
      while (this.acc >= STEP) { this.acc -= STEP; this.at += STEP; if (this.game.winner === null) this.game.step(STEP); }
      this.game.events.length = 0;
    }
    this.stage.draw(this.game, { dt, sdt, time: now / 1000, area });
  }
}
