// 聲音:CC0 取樣 + 即時合成的低頻層。瀏覽器規定要先有點擊或按鍵才能出聲。
const FILES = ['punch1', 'punch2', 'heavy', 'crack', 'block1', 'block2', 'paddle', 'tick', 'racket', 'body', 'swish1', 'swish2', 'swish3', 'bell', 'cheer',
  'v_1', 'v_2', 'v_3', 'v_begin', 'v_fight', 'v_time', 'v_tie', 'v_winner', 'v_flawless_victory', 'v_sudden_death', 'v_round_1', 'v_round_2', 'v_round_3', 'v_round_4', 'v_round_5'];
// 選手的喊聲:紅隊、藍隊各用一位配音。go 出力、hurt 挨打、win 得分、ko 倒地
const SHOUT = { go: 4, hurt: 2, win: 2, ko: 1 };
for (const slot of [0, 1]) for (const [kind, n] of Object.entries(SHOUT)) for (let i = 1; i <= n; i++) FILES.push(shoutFile(slot, kind, i));
function shoutFile(slot, kind, i) { return `p${slot}_${kind}${kind === 'ko' ? '' : i}`; }
const MUSIC = { lobby: 'music_lobby', pingpong: 'music_lobby', badminton: 'music_court', boxing: 'music_ring', darts: 'music_lobby' };
const buffers = {};
let ctx = null, out = null, musicBus = null, crowd = null, playing = null, wanted = null, muted = false;

async function load(name) {
  buffers[name] ??= fetch(`/assets/audio/${name}.ogg`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).catch(() => null);
  return buffers[name];
}

export async function unlock() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    const limiter = ctx.createDynamicsCompressor(); // 多個重擊疊在一起也不爆音
    limiter.threshold.value = -10; limiter.ratio.value = 8; limiter.attack.value = 0.002; limiter.release.value = 0.16;
    out = ctx.createGain();
    out.gain.value = muted ? 0 : 0.9;
    out.connect(limiter).connect(ctx.destination);
    musicBus = ctx.createGain();
    musicBus.connect(out);
    for (const f of FILES) load(f).then((b) => { buffers[f] = b; });
    load('crowd').then((b) => {
      if (!b) return;
      const s = ctx.createBufferSource();
      crowd = ctx.createGain();
      crowd.gain.value = 0.12;
      s.buffer = b; s.loop = true;
      s.connect(crowd).connect(out);
      s.start();
    });
  }
  await ctx.resume();
  music(wanted);
}
export const audible = () => ctx?.state === 'running' && !muted;
export function toggle() {
  muted = !muted;
  if (out) out.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.03);
}

export async function music(id) {
  wanted = id;
  const name = MUSIC[id];
  if (ctx?.state !== 'running' || !name) return;
  const vol = id === 'lobby' ? 0.42 : 0.3;
  if (playing?.name === name) { playing.gain.gain.setTargetAtTime(vol, ctx.currentTime, 0.4); return; }
  playing?.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
  playing?.source.stop(ctx.currentTime + 1.5);
  const mine = (playing = { name, gain: ctx.createGain(), source: ctx.createBufferSource() });
  mine.gain.gain.value = 0;
  mine.gain.connect(musicBus);
  mine.source.start = mine.source.start.bind(mine.source);
  const b = await load(name);
  if (playing !== mine || !b) { if (playing === mine) playing = null; return; }
  mine.source.buffer = b;
  mine.source.loop = true;
  mine.source.connect(mine.gain);
  mine.source.start();
  mine.gain.gain.setTargetAtTime(vol, ctx.currentTime, 0.5);
}

/** 觀眾隨戰況起伏;重擊時音樂瞬間讓出空間。 */
function roar(level, hold = 1.2) {
  if (!crowd) return;
  const t = ctx.currentTime;
  crowd.gain.cancelScheduledValues(t);
  crowd.gain.setTargetAtTime(level, t, 0.06);
  crowd.gain.setTargetAtTime(0.12, t + hold, 0.7);
}
function duck(to, time) {
  const t = ctx.currentTime;
  musicBus.gain.cancelScheduledValues(t);
  musicBus.gain.setTargetAtTime(to, t, 0.01);
  musicBus.gain.setTargetAtTime(1, t + time, 0.2);
}

function sample(name, vol = 1, { rate = 1, vary = 0.06, at = 0, pan = 0 } = {}) {
  const b = buffers[name];
  if (!(b instanceof AudioBuffer)) return;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = b;
  s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary); // 每次音高略不同,連打才不像機關槍
  g.gain.value = vol;
  const last = pan ? g.connect(new StereoPannerNode(ctx, { pan })) : g;
  s.connect(g);
  last.connect(out);
  s.start(ctx.currentTime + at);
}
function tone(freq, dur, { type = 'sine', to = freq, vol = 0.5, at = 0 } = {}) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur);
}
const voice = (name, at = 0) => sample(name, 0.95, { vary: 0, at });
const sub = (vol, dur = 0.22) => tone(150, dur, { to: 38, vol });
const either = (a, b) => (Math.random() < 0.5 ? a : b);

const spoke = [{ at: 0, i: 0 }, { at: 0, i: 0 }];
/** 選手喊聲:chance 是機率;同一人不會連續喊、也不會連續用同一段,聲音從他站的那一側出來。 */
function shout(slot, kind, vol, chance = 1, at = 0) {
  const me = spoke[slot];
  if (!me || Math.random() > chance || ctx.currentTime + at < me.at) return;
  me.at = ctx.currentTime + at + (kind === 'go' ? 0.7 : 0.45);
  me.i += 1 + Math.floor(Math.random() * Math.max(1, SHOUT[kind] - 1));
  sample(shoutFile(slot, kind, (me.i % SHOUT[kind]) + 1), vol, { vary: 0.04, at, pan: slot ? 0.35 : -0.35 });
}

const PLAY = {
  hit(ev, id) {
    if (id === 'badminton') { sample('racket', 0.75, { rate: 1.25 }); sample('swish1', 0.35); } else { sample('paddle', 0.9, { rate: 1.1 }); tone(1150, 0.05, { to: 820, vol: 0.25 }); }
    if (ev.perfect) { tone(1560, 0.16, { type: 'triangle', vol: 0.18 }); sub(0.3, 0.12); shout(ev.slot, 'go', 0.4, 0.45); }
  },
  smash(ev, id) {
    duck(0.35, 0.3);
    if (id === 'boxing') { sample('heavy', 1.2); sample('crack', 0.7); sample('punch1', 1, { rate: 0.8 }); sub(1, 0.32); } else { sample('racket', 1, { rate: 0.95 }); sample('crack', 0.8, { rate: 1.1 }); sample('swish3', 0.7); sub(0.8, 0.25); }
    shout(ev.slot, 'go', 0.75);
    if (id === 'boxing') shout(1 - ev.slot, 'hurt', 0.7, 1, 0.07);
    roar(0.42, 0.7);
  },
  throw() { sample('swish1', 0.5, { rate: 0.9 }); },
  stick(ev) {
    sample('block2', 0.8, { rate: 1.7 }); sample('tick', 0.5, { rate: 0.7 }); sub(0.35, 0.1);
    if (ev.kind === 'big') { duck(0.4, 0.3); sample('crack', 0.5, { rate: 1.3 }); sample('cheer', 0.5); roar(0.5, 1); [880, 1175, 1568].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.2, at: i * 0.06 })); }
  },
  punch(ev) { sample(either('punch1', 'punch2'), 1); sub(0.5, 0.13); shout(ev.slot, 'go', 0.4, 0.3); shout(1 - ev.slot, 'hurt', 0.5, 0.35, 0.05); },
  block() { sample(either('block1', 'block2'), 0.8); },
  whiff() { sample(either('swish2', 'swish1'), 0.5); },
  bounce(ev, id) { if (id === 'badminton') sample('body', 0.35, { rate: 1.5 }); else { sample('tick', 0.45, { rate: 0.9 }); tone(1400, 0.035, { to: 1100, vol: 0.12 }); } },
  award() { duck(0.4, 0.8); sample('cheer', 0.7); roar(0.7, 1.4); [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.26, { type: 'triangle', vol: 0.22, at: i * 0.07 })); },
  point(ev) { shout(ev.slot, 'win', 0.6, 0.7, 0.3); sample('cheer', 0.4); roar(0.5, 1); tone(660, 0.12, { type: 'triangle', vol: 0.22 }); tone(990, 0.24, { type: 'triangle', vol: 0.22, at: 0.1 }); },
  tick(ev) { voice(`v_${ev.n}`); tone(520, 0.1, { type: 'triangle', vol: 0.2 }); },
  go(ev, id) { if (id !== 'boxing') voice('v_begin'); tone(1040, 0.35, { type: 'triangle', vol: 0.25 }); roar(0.4, 0.8); },
  round(ev) { voice(`v_round_${Math.min(5, ev.n)}`); },
  fight() { sample('bell', 0.9, { vary: 0 }); voice('v_fight', 0.12); roar(0.4, 0.8); },
  overtime() { sample('bell', 0.9, { vary: 0 }); voice('v_sudden_death', 0.2); },
  time() { for (const at of [0, 0.28]) sample('bell', 0.9, { vary: 0, at }); voice('v_time', 0.4); },
  tie() { sample('bell', 0.9, { vary: 0 }); voice('v_tie', 0.4); },
  ko(ev) { shout(1 - ev.slot, 'ko', 0.9, 1, 0.08); shout(ev.slot, 'win', 0.7, 1, 1.5); duck(0.1, 1.4); sample('heavy', 1.4, { rate: 0.8 }); sample('crack', 1, { rate: 0.8 }); sub(1.2, 0.6); sample('body', 1, { rate: 0.7, at: 0.75 }); for (const at of [1.1, 1.4, 1.7]) sample('bell', 0.9, { vary: 0, at }); sample('cheer', 0.9, { at: 0.5 }); roar(0.7, 2.2); },
  win(ev) { shout(ev.slot, 'win', 0.7, 1, 1.4); sample('cheer', 1); roar(0.7, 3.4); voice(ev.flawless ? 'v_flawless_victory' : 'v_winner', 0.35); [523, 659, 784, 1047].forEach((f, i) => tone(f, i === 3 ? 0.7 : 0.16, { type: 'triangle', vol: 0.24, at: i * 0.13 })); },
};
export function play(ev, id) {
  if (audible()) PLAY[ev.e]?.(ev, id);
}
