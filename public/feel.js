// 命中停格與慢動作(秒):越重停越久,力道感主要來自這裡。大螢幕和手機畫面共用,兩邊才會同步。
const FREEZE = { hit: 0.018, smash: 0.085, punch: 0.045, block: 0.025, ko: 0.24, stick: 0.02 };

export class Feel {
  freeze = 0;
  slow = 0;

  event(ev, game, live = true) {
    if (ev.e === 'hit' && ev.perfect) this.freeze = Math.max(this.freeze, 0.045);
    else if (ev.e === 'stick' && ev.kind === 'big') this.freeze = 0.1;
    else if (FREEZE[ev.e]) this.freeze = Math.max(this.freeze, FREEZE[ev.e]);
    if (!live) return;
    if (ev.e === 'ko') this.slow = 1.1; // 決定性的一擊放慢看
    if (ev.e === 'point' && ['pingpong', 'badminton'].includes(game.id) && Math.max(...game.score) >= 7) this.slow = 0.9;
  }

  /** 真實時間 → 遊戲時間。 */
  step(dt) {
    this.freeze -= dt;
    this.slow -= dt;
    return this.freeze > 0 ? 0 : dt * (this.slow > 0 ? 0.3 : 1);
  }
}
