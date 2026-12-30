import { connect } from './net.js';
import { RANGE } from './games/pingpong.js';
import { Practice } from './practice.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const KEY = 'duel-seat'; // sessionStorage:重新整理或鎖屏後能拿回原本的位子

let net = null, state = null, slot = 0, online = false, hostOn = true;

// ---- 入場 ----
$('#code').value = (params.get('room') || '').toUpperCase().slice(0, 4);
try { $('#name').value = localStorage.getItem('duel-name') || ''; } catch {}

const ERRORS = {
  no_room: '找不到這個房間。請核對大螢幕上的代碼。',
  full: '這個房間已經有兩位選手了。有人離開後再試一次。',
};

function join(seat) {
  net?.close();
  $('#join button').disabled = true;
  $('#error').textContent = '連線中…';
  let current = seat;
  net = connect({
    hello: () => ({ t: 'join', ...current }),
    onStatus(ok) {
      online = ok;
      if (!ok) release();
      if (!ok && $('#play').hidden) $('#error').textContent = '連不上伺服器,重試中。請確認手機和大螢幕在同一個 Wi-Fi。';
      render();
    },
    onGone: (code) => leave(code === 4001 ? '你已在另一個分頁入場。' : '房間已關閉。'),
    onMessage(msg) {
      if (msg.t === 'joined') {
        current = { code: msg.code, name: msg.name, token: msg.token };
        slot = msg.slot;
        hostOn = msg.host;
        sessionStorage.setItem(KEY, JSON.stringify(current));
        document.body.dataset.slot = slot;
        $('#join').hidden = true;
        $('#play').hidden = false;
        render();
        openView();
      } else if (msg.t === 'state') { state = msg.d; if (practice && (state.phase !== 'lobby' || state.game !== practice.id)) stopPractice(); render(); }
      else if (msg.t === 'fx') buzz(msg.d?.buzz);
      else if (msg.t === 'view') view?.ready && view.push(msg.d);
      else if (msg.t === 'host') { hostOn = msg.connected; render(); }
      else if (msg.t === 'error') leave(ERRORS[msg.reason] || '無法入場,請再試一次。');
    },
  });
}

function leave(message) {
  if (practice) stopPractice();
  net?.close();
  net = null;
  state = null;
  sessionStorage.removeItem(KEY);
  delete document.body.dataset.slot;
  $('#play').hidden = true;
  $('#join').hidden = false;
  $('#join button').disabled = false;
  $('#error').textContent = message;
}

$('#join').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('#code').value.trim().toUpperCase(), name = $('#name').value.trim();
  try { localStorage.setItem('duel-name', name); } catch {}
  document.activeElement?.blur();
  document.documentElement.requestFullscreen?.().catch(() => {}); // iPhone 不支援,略過
  join({ code, name });
});

try {
  const seat = JSON.parse(sessionStorage.getItem(KEY) || 'null');
  if (seat && (!params.get('room') || params.get('room').toUpperCase() === seat.code)) join(seat);
} catch {}

// ---- 送出 ----
const send = (d) => net?.send({ t: 'input', d });
const input = (d) => (practice ? practice.input(d) : send(d)); // 練習時動作留在手機上
const cur = () => practice?.phone ?? state;
const buzz = (ms) => { if (ms) navigator.vibrate?.(ms); };

// ---- 畫面 ----
const HOWTO = {
  pingpong: ['手指滑動,球拍跟著走', '把球拍移到圈圈上,碰到球就會打回去。\n往旁邊滑控制方向;\n圈圈合上時往前快滑更大力,往後拉是短球'],
  badminton: ['球飛過來時,滑一下', '跑位和起跳都自動,早一點滑也行。\n往上滑打高遠,往下滑殺球,往旁邊滑打平快'],
  boxing: ['左右半邊往上滑,出左右拳', '按住不動是防禦。\n往下滑打肚子,往旁邊滑閃躲,\n按住再往上滑是重拳'],
  darts: ['按住畫面瞄準,放開射出', '拖曳移動準心,準心晃到目標上的瞬間放開。\n圈圈變白時最穩,撐太久會抖'],
};
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

function prompt() {
  if (!online) return '斷線了,重新連線中…';
  if (!hostOn) return '大螢幕斷線了,等它回來';
  if (!state) return '入場中…';
  if (practice) return practice.phone.prompt;
  if (state.paused) return '暫停:等對手回來';
  if (state.phase === 'countdown') return `準備 ${state.count}`;
  if (state.phase === 'over') return state.result === 'win' ? '你贏了!' : '這場輸了';
  if (state.phase === 'play') return state.prompt;
  if (!state.opp?.connected) return '雙人:等朋友掃碼。單人:選電腦';
  if (state.opp.cpu) return `對手:${state.opp.name}`;
  if (state.opp.practice) return `${state.opp.name} 練習中`;
  return state.opp.ready ? `${state.opp.name} 準備好了` : `對手:${state.opp.name}`;
}

function render() {
  if ($('#play').hidden) return;
  setText($('#prompt'), prompt());
  const now = cur();
  setText($('#score'), now?.score ? now.score.join(' : ') : '');
  const layout = now?.layout ?? 'lobby', inLobby = layout === 'lobby';
  $('#lobby').hidden = !inLobby;
  if ($('#match').hidden !== inLobby) release();
  $('#match').hidden = inLobby;
  if (inLobby && view?.ready) view.clear();
  $('#motion').hidden = !(canMotion && !motionOn && !practice && state && state.game === 'badminton');
  $('#skip').hidden = $('#coach').hidden = !practice;
  if (inLobby && state) {
    for (const b of document.querySelectorAll('#games button')) b.setAttribute('aria-pressed', b.dataset.game === state.game);
    $('#cpu').hidden = Boolean(state.opp?.connected && !state.opp.cpu);
    for (const b of document.querySelectorAll('#cpu button')) b.setAttribute('aria-pressed', b.dataset.level === state.opp?.cpu);
    const [main, more] = HOWTO[state.game];
    setText($('#howto b'), main);
    setText($('#howto span'), more);
    $('#ready').setAttribute('aria-pressed', state.ready);
    const known = learned.has(state.game);
    setText($('#ready'), state.ready ? '準備好了,等對手(點一下取消)' : wantPractice ? '畫面載入中…' : known ? '準備' : '準備(先練習)');
    $('#drill').hidden = !known || state.ready;
  } else if (state) {
    $('#aim').hidden = false;
    $('#aim').dataset.layout = layout;
    $('#aim').classList.toggle('idle', layout === 'aim' ? !state.turn : used || Boolean(practice));
    setText($('#aim span'), layout === 'aim' ? '按住瞄準,放開射出' : '手指在這裡滑動');
    $('#vitals').hidden = layout !== 'fists' || Boolean(practice);
    if (state.turn && !myTurn && state.phase === 'play') { aim = { x: 0, y: 0 }; buzz(80); } // 輪到自己,震一下提醒
    myTurn = Boolean(state.turn);
  }
}
for (const b of document.querySelectorAll('#games button')) b.onclick = () => send({ k: 'pick', game: b.dataset.game });
for (const b of document.querySelectorAll('#cpu button')) b.onclick = () => send({ k: 'cpu', level: b.dataset.level });
$('#ready').onclick = () => {
  if (!state) return; // 還沒收到大螢幕的現況,不知道要練哪一項
  buzz(20);
  if (state && !state.ready && !learned.has(state.game)) startPractice(true);
  else send({ k: 'ready', on: !state?.ready });
};

// ---- 基礎練習:每個項目第一次玩之前先練,練過就記在這支手機 ----
const learned = new Set();
try { for (const id of JSON.parse(localStorage.getItem('duel-learned') || '[]')) learned.add(id); } catch {}
let practice = null, thenReady = false, wantPractice = false, shownStep = '';

function startPractice(ready) {
  thenReady = ready;
  if (!view?.ready) { // 畫面還在載入就等它;這支手機畫不出來就直接上場
    if (view?.failed) return finishPractice();
    wantPractice = true;
    return render();
  }
  wantPractice = false;
  practice = new Practice(state.game, slot);
  view.practice = practice;
  shownStep = '';
  send({ k: 'practice', on: true });
  render();
}
function stopPractice() {
  release();
  practice = null;
  if (view) view.practice = null;
  view?.clear?.();
  send({ k: 'practice', on: false });
}
/** 練完或跳過:記下來,原本按的是「準備」就直接準備好。 */
function finishPractice() {
  const id = practice?.id ?? state?.game;
  if (practice) stopPractice();
  wantPractice = false;
  learned.add(id);
  try { localStorage.setItem('duel-learned', JSON.stringify([...learned])); } catch {}
  if (thenReady) send({ k: 'ready', on: true });
  render();
}
$('#drill').onclick = () => { buzz(20); startPractice(false); };
$('#skip').onclick = finishPractice;

/** 教學卡:文字、進度點、手指示範。 */
function showStep() {
  const { step, count, at, rest, finished } = practice, key = [at, count, rest > 0].join();
  if (finished) return finishPractice();
  if (key === shownStep) return;
  if (rest > 0) buzz([30, 40, 30]);
  shownStep = key;
  const good = rest > 0, last = at === practice.steps.length - 1;
  setText($('#coach b'), good ? (last ? '練習完成!' : '做得好!') : step.text);
  $('#coach').classList.toggle('good', good);
  $('#coach ol').replaceChildren(...Array.from({ length: step.goal }, (_, i) => Object.assign(document.createElement('li'), { className: i < count ? 'done' : '' })));
  setText($('#prompt'), `基礎練習 ${at + 1} / ${practice.steps.length}`);
  $('#hint').dataset.move = good ? '' : step.hint;
}

// ---- 羽球、拳擊:在畫面上滑動。滑出一小段就觸發,不等手指放開;左右手可以同時滑 ----
const SWIPE = 26, HOLD = 130; // 滑多遠算一次(px)、按住多久算防禦(ms)
const touches = new Map(); // pointerId → { x, y, pad, box, done, held, timer }

function startSwipe(e, now) {
  if (touches.has(e.pointerId)) return;
  try { aimEl.setPointerCapture(e.pointerId); } catch {}
  const box = aimEl.getBoundingClientRect(), fists = now.layout === 'fists';
  const t = { x: e.clientX, y: e.clientY, pad: fists && e.clientX < box.left + box.width / 2 ? 'l' : 'r', fists, box, done: false, held: false };
  if (fists) t.timer = setTimeout(() => { t.held = true; input({ k: 'hold', pad: t.pad, on: true }); }, HOLD);
  touches.set(e.pointerId, t);
}
function moveSwipe(e) {
  const t = touches.get(e.pointerId), dx = e.clientX - t.x, dy = e.clientY - t.y;
  if (t.done || Math.hypot(dx, dy) < SWIPE) return;
  const dir = Math.abs(dx) > Math.abs(dy) ? 'side' : dy < 0 ? 'up' : 'down';
  act(t, t.fists ? { up: t.held ? 'up' : 'tap', down: 'down', side: slot ? 'right' : 'left' }[dir] : dir === 'side' ? 'tap' : dir);
  streak(t, dx, dy);
}
function endSwipe(id, cancelled) {
  const t = touches.get(id);
  if (!t) return;
  touches.delete(id);
  if (!t.done && !t.held && !cancelled) act(t, 'tap'); // 點一下也算
  drop(t);
}
/** 放掉防禦。 */
function drop(t) {
  clearTimeout(t.timer);
  if (t.held) input({ k: 'hold', pad: t.pad, on: false });
  t.held = false;
}
function act(t, g) {
  t.done = used = true;
  aimEl.classList.add('idle');
  drop(t);
  gesture(t.pad, g);
}
/** 滑動的回饋:沿著手指方向閃一道光。 */
function streak(t, dx, dy) {
  const el = document.createElement('i');
  el.className = 'streak';
  el.style.cssText = `left:${t.x - t.box.left}px;top:${t.y - t.box.top}px;rotate:${Math.atan2(dy, dx)}rad`;
  aimEl.append(el);
  setTimeout(() => el.remove(), 260);
}
function gesture(pad, g) {
  input({ k: 'gesture', pad, g });
  buzz(10);
}

// ---- 桌球:球拍跟著手指。finger 為畫面座標 -1..1 ----
let used = false, sent = { x: 0, y: 0, at: 0 }, finger = null, ticked = false;
function moveFinger(e) {
  const box = aimEl.getBoundingClientRect();
  finger = { id: e.pointerId, x: ((e.clientX - box.left) / box.width) * 2 - 1, y: 1 - ((e.clientY - box.top) / box.height) * 2 };
  if (view?.ready) view.stage.finger = finger;
  else sendPaddle((slot ? -finger.x : finger.x) * RANGE); // 沒有畫面時直接照手指位置
}
function sendPaddle(w) {
  const now = performance.now(), x = Math.round((w / RANGE) * 1000) / 1000, y = Math.round((finger?.y ?? sent.y) * 1000) / 1000;
  if (now - sent.at < (x === sent.x && y === sent.y ? 250 : 25)) return; // 沒動也定期重送:換場時大螢幕會把球拍歸零
  sent = { x, y, at: now };
  input({ k: 'aim', x, y });
}

// ---- 飛鏢:在畫面上按住拖曳。準心 -1..1,是相對移動,手指不必按在特定位置 ----
let aim = { x: 0, y: 0 }, myTurn = false, aimSent = 0, touch = null;
const aimEl = $('#aim');
aimEl.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const now = cur();
  if (now?.layout === 'swing' || now?.layout === 'fists') return startSwipe(e, now);
  if (now?.layout === 'paddle') {
    if (finger) return;
    try { aimEl.setPointerCapture(e.pointerId); } catch {}
    used = true;
    aimEl.classList.add('idle');
    moveFinger(e);
    if (now.serving) { buzz(12); input({ k: 'gesture', pad: 'r', g: 'tap' }); }
    return;
  }
  if (touch || !state?.turn || state.phase !== 'play') return;
  try { aimEl.setPointerCapture(e.pointerId); } catch {}
  touch = { id: e.pointerId, x: e.clientX, y: e.clientY, from: { ...aim }, trail: [] };
  aimEl.classList.add('on');
  input({ k: 'aim', ...aim });
});
aimEl.addEventListener('pointermove', (e) => {
  if (touches.has(e.pointerId)) return moveSwipe(e);
  if (cur()?.layout === 'paddle') { if (!finger || finger.id === e.pointerId) moveFinger(e); return; } // 一直按著沒放的手指也認得
  const t = touch;
  if (!t || t.id !== e.pointerId) return;
  const box = aimEl.getBoundingClientRect(), k = Math.min(box.width, box.height) * 0.5, lim = (n) => Math.round(Math.max(-1, Math.min(1, n)) * 1000) / 1000;
  aim = { x: lim(t.from.x + (e.clientX - t.x) / k), y: lim(t.from.y - (e.clientY - t.y) / k) };
  const now = performance.now();
  t.trail.push({ now, py: e.clientY, ...aim });
  if (t.trail.length > 30) t.trail.shift();
  if (now - aimSent > 25) { aimSent = now; input({ k: 'aim', ...aim }); }
});
function endAim(cancelled) {
  const t = touch;
  if (!t) return;
  touch = null;
  aimEl.classList.remove('on');
  if (cancelled) return input({ k: 'hold', pad: 'r', on: false });
  // 往上甩著放開也可以:取甩動之前的準心,才不會射偏
  const now = performance.now(), before = t.trail.findLast((p) => now - p.now > 120), last = t.trail.at(-1);
  if (before && last && before.py - last.py > 60) aim = { x: before.x, y: before.y };
  input({ k: 'aim', ...aim });
  input({ k: 'throw' });
  buzz(25);
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  aimEl.addEventListener(type, (e) => { endSwipe(e.pointerId, type !== 'pointerup'); if (finger?.id === e.pointerId) finger = null; if (touch?.id === e.pointerId) endAim(type !== 'pointerup'); });
}

function release() {
  finger = null;
  endAim(true);
  for (const id of [...touches.keys()]) endSwipe(id, true);
}
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });

// ---- 個人比賽畫面:3D 載不起來也能玩,看大螢幕就好 ----
let view = null;
async function openView() {
  if (view) return;
  view = {};
  setText($('#wait'), '畫面載入中…');
  try {
    const { View } = await import('./view.js');
    const v = new View($('#view'), slot);
    await v.load();
    view = v;
    window.__view = v; // 除錯用
    setText($('#wait'), '');
    requestAnimationFrame(paint);
    if (wantPractice) startPractice(thenReady);
  } catch (err) {
    console.error(err);
    setText($('#wait'), '這支手機無法顯示比賽畫面。看大螢幕,在這裡滑動一樣能玩');
    view.failed = true;
    if (wantPractice) finishPractice();
  }
}

const bars = [...document.querySelectorAll('#vitals u')];
function paint(now) {
  requestAnimationFrame(paint);
  if ($('#match').hidden) return;
  view.stage.slot = slot;
  const { clientWidth: w, clientHeight: h } = $('#view');
  if (w && h) view.draw(now, { x: 0, y: 0, w, h });
  const g = view.game;
  if (practice) { showStep(); if (!practice) return; }
  $('#hint').hidden = !practice || Boolean(finger) || touches.size > 0;
  const live = cur()?.phase === 'play', ready = live && view.stage.ready === slot;
  if (g?.id === 'pingpong') {
    if (view.stage.mine) sendPaddle(view.stage.mine.w);
  }
  if (ready && !ticked) buzz(8); // 圈圈合上,輕震一下
  ticked = ready;
  if (g?.id === 'boxing') {
    const me = g.players[slot], foe = g.players[1 - slot];
    [me.hp, me.st, foe.hp].forEach((n, i) => { bars[i].style.transform = `scaleX(${Math.max(0, n) / 100})`; });
  }
}

// ---- 體感揮拍:瀏覽器只在 HTTPS 下開放動作感測器 ----
const canMotion = isSecureContext && 'DeviceMotionEvent' in window && navigator.maxTouchPoints > 0;
let motionOn = false, lastSwing = 0;

$('#motion').onclick = async () => {
  try {
    if (DeviceMotionEvent.requestPermission && (await DeviceMotionEvent.requestPermission()) !== 'granted') {
      return setText($('#motion'), '未取得權限');
    }
  } catch { return setText($('#motion'), '無法開啟體感'); }
  motionOn = true;
  addEventListener('devicemotion', onMotion);
  render();
};

function onMotion(e) {
  const a = e.acceleration, g = e.accelerationIncludingGravity;
  if (!a || a.x === null || !g || practice || state?.phase !== 'play' || state.game !== 'badminton') return;
  const force = Math.hypot(a.x, a.y, a.z);
  if (force < 14 || performance.now() - lastSwing < 420) return;
  lastSwing = performance.now();
  // 靜止時感測器讀到的重力反方向就是「上」;兩者內積即為往上揮的力道。iOS 正負相反,但相乘後抵消
  const ux = g.x - a.x, uy = g.y - a.y, uz = g.z - a.z;
  const up = (a.x * ux + a.y * uy + a.z * uz) / (Math.hypot(ux, uy, uz) || 1) / force;
  gesture('r', up > 0.6 ? 'up' : up < -0.6 ? 'down' : slot ? 'left' : 'right');
}

// ---- 鍵盤:沒有第二支手機時,用電腦開 /play 也能玩 ----
const KEYMAP = { KeyI: ['r', 'up'], KeyK: ['r', 'down'], KeyJ: ['r', 'left'], KeyL: ['r', 'right'], Space: ['r', 'tap'], KeyF: ['l', 'tap'] };
function onKey(e) {
  const now = cur();
  if ($('#play').hidden || !now || now.layout === 'lobby') return;
  const on = e.type === 'keydown';
  if (e.repeat) return;
  if (on && KEYMAP[e.code]) { e.preventDefault(); gesture(...KEYMAP[e.code]); }
  if (e.code === 'ShiftLeft' && now.layout === 'fists') input({ k: 'hold', pad: 'l', on });
}
addEventListener('keydown', onKey);
addEventListener('keyup', onKey);
