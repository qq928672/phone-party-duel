import { connect } from './net.js';
import { Match, GAMES, snapshot } from './match.js';
import { Bot } from './games/bots.js';
import { Stage, LOOK } from './stage/stage.js';
import * as audio from './audio.js';
import { Feel } from './feel.js';

const $ = (s) => document.querySelector(s);
const STEP = 1 / 120;
const KEY = 'duel-host';
const match = new Match();
let stage = null; // 載入完才有
const lobby = $('#lobby'), big = $('#big');
let demo = null;
let online = false;
let gone = false;
const sent = ['', '']; // 上次推給各手機的狀態,內容沒變就不重送

// ---- 連線 ----
const net = connect({
  hello: () => ({ t: 'create', resume: JSON.parse(sessionStorage.getItem(KEY) || 'null') }),
  onStatus: (ok) => { online = ok; },
  onGone: () => { gone = true; },
  onMessage(msg) {
    if (msg.t === 'created') {
      sessionStorage.setItem(KEY, JSON.stringify({ code: msg.code, token: msg.token }));
      $('#code').textContent = msg.code;
      showUrl(msg.playUrl);
      $('#qr').innerHTML = msg.qrSvg; // 由伺服器產生的 SVG,不含使用者輸入的文字
      msg.players.forEach((p, slot) => {
        if (p) match.setPlayer(slot, p.name, p.connected);
        else if (match.players[slot] && !match.players[slot].cpu) match.setPlayer(slot, match.players[slot].name, false);
      });
      sent.fill('');
    } else if (msg.t === 'player') {
      match.setPlayer(msg.slot, msg.name, msg.connected);
      sent[msg.slot] = '';
      if (msg.connected && match.phase === 'lobby') audio.play({ e: 'point' });
    } else if (msg.t === 'input') {
      match.input(msg.slot, msg.d);
    } else if (msg.t === 'error') {
      $('#url').textContent = '伺服器房間已滿,請稍後重新整理';
    }
    pushState(); // 不等下一次重繪:分頁在背景時瀏覽器不會重繪
  },
});

/** 網址只在網域的點和斜線前換行,不會斷在字中間;IP 位址不拆。 */
function showUrl(url) {
  const { host, pathname } = new URL(url), dot = /[a-z]/i.test(host) ? host.indexOf('.') : -1;
  const parts = dot > 0 ? [host.slice(0, dot), host.slice(dot) + pathname] : [host, pathname];
  $('#url').replaceChildren(...parts.map((text) => Object.assign(document.createElement('span'), { textContent: text })));
}

function pushState() {
  for (const slot of [0, 1]) {
    if (!match.players[slot]?.connected || match.players[slot].cpu) continue;
    const d = match.phoneState(slot), key = JSON.stringify(d);
    if (key !== sent[slot]) { sent[slot] = key; net.send({ t: 'state', to: slot, d }); }
  }
}

/** 打擊感回饋:打到的人和被打的人震動不同。 */
function pushFx(ev) {
  const buzz = (to, ms) => net.send({ t: 'fx', to, d: { buzz: ms } });
  if (ev.e === 'hit') buzz(ev.slot, ev.perfect ? 35 : 18);
  if (ev.e === 'smash' || ev.e === 'punch') {
    buzz(ev.slot, ev.e === 'smash' ? 45 : 18);
    if (match.gameId === 'boxing') buzz(1 - ev.slot, ev.e === 'smash' ? [90, 40, 90] : 60);
  }
  if (ev.e === 'stick') buzz(ev.slot, ev.kind === 'big' ? [60, 40, 110] : 25);
  if (ev.e === 'block') buzz(1 - ev.slot, 15);
  if (ev.e === 'win') buzz(ev.slot, [60, 60, 60, 60, 160]);
}

/** 手機上的個人畫面:每秒 20 次把比賽現況送過去,有事件就馬上送。手機自己補中間的畫格。 */
const view = { at: 0, sent: 0, events: [] };
function pushView(now) {
  const events = view.events.splice(0);
  if (!match.game || !match.players.some((p) => p?.connected && !p.cpu)) return;
  if (!events.length && now - view.sent < 48) return;
  view.sent = now;
  net.send({ t: 'view', to: 'all', d: snapshot(match, view.at, events) });
}

// ---- 介面 ----
for (const [id, g] of Object.entries(GAMES)) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.game = id;
  b.innerHTML = `<b>${g.name}</b>${g.rule}`;
  b.onclick = () => match.pick(id);
  $('.sports').append(b);
}
big.querySelector('button').onclick = () => match.toLobby();
$('#sound').onclick = () => { if (!justUnlocked) audio.toggle(); updateSound(); };
$('#full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});

// 第一次點擊或按鍵就解鎖聲音;之後按鈕才是開關
let justUnlocked = false, unlocked = false;
const updateSound = () => { $('#sound').textContent = audio.audible() ? '關閉聲音' : '開啟聲音'; };
async function unlock() {
  if (unlocked) return;
  unlocked = justUnlocked = true;
  await audio.unlock();
  updateSound();
  setTimeout(() => { justUnlocked = false; }, 400);
}
addEventListener('pointerdown', unlock);
addEventListener('keydown', unlock);

const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

function updateUi() {
  const inLobby = match.phase === 'lobby';
  lobby.hidden = !inLobby;
  document.documentElement.style.setProperty('--accent', `#${LOOK[match.gameId].accent.toString(16).padStart(6, '0')}`);
  updateHud();
  if (inLobby) {
    for (const el of document.querySelectorAll('.seat')) {
      const slot = Number(el.dataset.slot), p = match.players[slot];
      el.classList.toggle('empty', !p?.connected);
      setText(el.children[0], p?.connected ? p.name : '等人入場');
      const won = match.result?.winner === slot ? '上一場獲勝。' : '';
      setText(el.children[1], !p?.connected ? match.players[1 - slot]?.connected ? '雙人:朋友掃碼入場。單人:在手機上選電腦' : '掃描 QR Code 入場' : won + (p.cpu ? '朋友掃碼就能接手' : p.practice ? '練習中' : p.ready ? '準備好了' : '在手機上按「準備」'));
    }
    for (const b of document.querySelectorAll('.sports button')) b.setAttribute('aria-pressed', b.dataset.game === match.gameId);
  }

  let title = '', note = '', exit = false, cjk = true;
  if (gone) { title = '這個畫面已停用'; note = '房間在別的分頁開啟了。要在這裡玩,請重新整理'; }
  else if (!online) { note = '與伺服器斷線,重新連線中…'; }
  else if (match.paused) {
    const names = match.players.filter((p) => !p?.connected).map((p) => p?.name).join('、');
    title = '暫停'; note = `${names} 斷線了。重新打開手機網頁,或輸入代碼 ${$('#code').textContent} 就能接著打`; exit = true;
  } else if (match.phase === 'countdown') { title = String(Math.max(1, Math.ceil(match.timer))); cjk = false; note = GAMES[match.gameId].tip; }
  else if (match.phase === 'over') { title = `${match.players[match.result.winner]?.name} 獲勝`; note = `${match.result.score[0]} 比 ${match.result.score[1]}`; }
  else if (match.game?.id === 'boxing' && match.game.state === 'intro') title = `第 ${match.game.round} 回合`;
  else if (match.game?.id === 'boxing' && match.game.state === 'end') {
    const r = match.game.result;
    title = r.ko ? 'K.O.' : r.winner === null ? '平手' : '時間到';
  }
  big.hidden = !title && !note;
  const [b, span, btn] = big.children;
  if (title && b.textContent !== title) { b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
  setText(b, title); b.hidden = !title; b.classList.toggle('cjk', cjk);
  setText(span, note); span.hidden = !note;
  btn.hidden = !exit;
}

const hud = $('#hud'), sides = [...hud.querySelectorAll('.side')], shown = [100, 100];
function updateHud() {
  const g = match.game;
  hud.hidden = !g || g.id === 'darts';
  updateMachine(g?.id === 'darts' ? g : null);
  if (!g) return;
  hud.classList.toggle('boxing', g.id === 'boxing');
  sides.forEach((el, i) => {
    setText(el.querySelector('.name'), match.players[i]?.name ?? '');
    const num = el.querySelector('.num'), score = String(g.score[i]);
    if (num.textContent !== score) {
      num.textContent = score;
      num.classList.remove('pop');
      void num.offsetWidth; // 重新觸發動畫
      num.classList.add('pop');
    }
    if (g.id !== 'boxing') return;
    const { hp, st } = g.players[i];
    shown[i] = hp > shown[i] ? hp : shown[i] + (hp - shown[i]) * 0.05; // 白色殘影 = 剛扣掉的血
    const [ghost, life] = el.querySelector('.hp').children;
    ghost.style.transform = `scaleX(${shown[i] / 100})`;
    life.style.transform = `scaleX(${hp / 100})`;
    el.querySelector('.st').firstElementChild.style.transform = `scaleX(${st / 100})`;
  });
  if (g.id === 'boxing') {
    setText($('.clock strong'), g.overtime ? '∞' : String(Math.ceil(g.clock)));
    setText($('.clock span'), g.overtime ? '下一拳定勝負' : `第 ${g.round} 回合`);
  }
}

// ---- 飛鏢機:左右各半邊,上方計分、下方逐輪分數 ----
const machine = $('#machine'), screens = [...machine.querySelectorAll('.screen')];
function updateMachine(g) {
  machine.hidden = !g;
  if (!g) return;
  const from = Math.max(0, g.round - g.rounds); // 加賽時只留最近五輪
  setText(machine.querySelector('.round b'), g.round > g.rounds ? '加賽' : `第 ${g.round} / ${g.rounds} 輪`);
  machine.querySelector('.round u').style.transform = `scaleX(${g.state === 'aim' ? Math.max(0, g.clock / g.limit) : 0})`;
  screens.forEach((el, i) => {
    const active = g.turn === i, gap = g.score[i] - g.score[1 - i], cur = active ? g.darts : g.log[i].at(-1) ?? [];
    el.classList.toggle('active', active);
    setText(el.querySelector('header b'), match.players[i]?.name ?? '');
    setText(el.querySelector('i'), active ? '輪到你' : '等對手');
    const total = el.querySelector('.total'), score = String(g.score[i]);
    if (total.textContent !== score) { total.textContent = score; total.classList.remove('pop'); void total.offsetWidth; total.classList.add('pop'); }
    setText(el.querySelector('.gap'), gap > 0 ? `領先 ${gap}` : gap < 0 ? `落後 ${-gap}` : '平手');
    [...el.querySelectorAll('.throws li')].forEach((li, n) => {
      setText(li, cur[n]?.short ?? '');
      li.className = cur[n]?.kind ?? (active && g.state !== 'show' && n === cur.length ? 'next' : '');
    });
    [...el.querySelectorAll('.rounds li')].forEach((li, r) => {
      const darts = g.log[i][from + r] ?? [];
      li.className = from + r === g.round - 1 ? 'now' : '';
      setText(li.children[0], `R${from + r + 1}`);
      setText(li.children[1], darts.length ? String(darts.reduce((a, d) => a + d.points, 0)) : '');
    });
  });
}

// ---- 主迴圈 ----
function makeDemo() {
  const game = GAMES[match.gameId].make();
  return { id: match.gameId, game, bots: [new Bot(0), new Bot(1)] };
}
const feel = new Feel();
let last = performance.now(), acc = 0;

function handle(ev, game, live) {
  stage.event(ev, game);
  feel.event(ev, game, live);
  if (!live) return;
  audio.play(ev, game.id);
  pushFx(ev);
  view.events.push(ev);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const sdt = feel.step(dt);
  acc += sdt;
  const before = match.game;
  while (acc >= STEP) {
    acc -= STEP;
    view.at += STEP;
    match.step(STEP);
    if (!match.game) {
      if (demo?.id !== match.gameId || demo.game.winner !== null) { demo = makeDemo(); stage.reset(); }
      demo.bots.forEach((b) => b.step(demo.game, STEP));
      demo.game.step(STEP);
      for (const ev of demo.game.events.splice(0)) handle(ev, demo.game, false);
    }
    for (const ev of match.events.splice(0)) handle(ev, match.game ?? demo.game, true);
  }
  if (match.game !== before) stage.reset();
  pushView(now);
  audio.music(match.game?.id ?? 'lobby');

  pushState();
  updateUi();
  const W = innerWidth, H = innerHeight, area = { x: 0, y: H * 0.04, w: W, h: H * 0.94 };
  if (!match.game) {
    // 大廳:舞台放在座位名稱以下、選單以上,掃碼區在左邊或下面
    const join = $('.join'), sports = $('.sports');
    if (join.offsetWidth < W) area.x = join.offsetWidth;
    area.w = W - area.x;
    area.y = $('.seats').offsetHeight * 0.8;
    area.h = sports.offsetTop - area.y - 10;
  }
  if (match.game?.id === 'darts') { // 靶放在計分列和逐輪分數之間
    const top = screens[0].firstElementChild.offsetHeight, bottom = screens[0].lastElementChild.offsetHeight;
    area.y = top + 6;
    area.h = H - top - bottom - 12;
  }
  stage.draw(match.game ?? demo.game, { dt, sdt, time: now / 1000, area });
}

updateUi();
try {
  stage = new Stage($('#stage'));
  await stage.load();
  demo = makeDemo();
  requestAnimationFrame(frame);
} catch (err) {
  console.error(err);
  $('.join p').textContent = '這台電腦的瀏覽器無法顯示 3D 畫面。請更新 Chrome 或 Edge,並在設定裡開啟「硬體加速」。';
}
window.__duel = { match, stage }; // 除錯用
