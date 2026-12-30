import { connect } from './net.js';
import { RANGE } from './games/pingpong.js';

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
      } else if (msg.t === 'state') { state = msg.d; render(); }
      else if (msg.t === 'fx') buzz(msg.d?.buzz);
      else if (msg.t === 'view') view?.ready && view.push(msg.d);
      else if (msg.t === 'host') { hostOn = msg.connected; render(); }
      else if (msg.t === 'error') leave(ERRORS[msg.reason] || '無法入場,請再試一次。');
    },
  });
}

function leave(message) {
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
const input = (d) => net?.send({ t: 'input', d });
const buzz = (ms) => { if (ms) navigator.vibrate?.(ms); };

// ---- 畫面 ----
const HOWTO = {
  pingpong: ['手指滑動,球拍跟著走', '把球拍移到圈圈上,碰到球就會打回去。\n圈圈合上時往前快滑更大力;\n「高球」「短球」先按好,下一拍就會用'],
  badminton: ['球靠近時,按「揮拍」', '跑位和起跳都自動。\n想變化再用「高遠球」和「小球」'],
  boxing: ['左拳、右拳連打', '按住「防禦」擋下來。\n「重拳」最痛但慢,「打肚子」破防禦,「閃躲」後立刻反擊'],
  darts: ['按住畫面瞄準,放開射出', '拖曳移動準心,準心晃到目標上的瞬間放開。\n圈圈變白時最穩,撐太久會抖'],
};
// [代號, 字, 哪隻手, 動作, 大按鈕];動作 hold = 按住才有效,back = 往後閃
const KEYS = {
  pingpong: [['high', '高球', 'r', 'up'], ['short', '短球', 'r', 'down']],
  badminton: [['high', '高遠球', 'r', 'up'], ['short', '小球', 'r', 'down'], ['swing', '揮拍', 'r', 'tap', true]],
  boxing: [['guard', '防禦', 'l', 'hold'], ['dodge', '閃躲', 'r', 'back'], ['belly', '打肚子', 'r', 'down'], ['heavy', '重拳', 'r', 'up'], ['left', '左拳', 'l', 'tap', true], ['right', '右拳', 'r', 'tap', true]],
};
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

function prompt() {
  if (!online) return '斷線了,重新連線中…';
  if (!hostOn) return '大螢幕斷線了,等它回來';
  if (!state) return '入場中…';
  if (state.paused) return '暫停:等對手回來';
  if (state.phase === 'countdown') return `準備 ${state.count}`;
  if (state.phase === 'over') return state.result === 'win' ? '你贏了!' : '這場輸了';
  if (state.phase === 'play') return state.prompt;
  if (!state.opp?.connected) return '雙人:等朋友掃碼。單人:選電腦';
  if (state.opp.cpu) return `對手:${state.opp.name}`;
  return state.opp.ready ? `${state.opp.name} 準備好了` : `對手:${state.opp.name}`;
}

function render() {
  if ($('#play').hidden) return;
  setText($('#prompt'), prompt());
  setText($('#score'), state?.score ? state.score.join(' : ') : '');
  const layout = state?.layout ?? 'lobby', inLobby = layout === 'lobby';
  $('#lobby').hidden = !inLobby;
  if ($('#match').hidden !== inLobby) release();
  $('#match').hidden = inLobby;
  if (inLobby && view?.ready) view.clear();
  $('#motion').hidden = !(canMotion && !motionOn && state && state.game === 'badminton');
  if (inLobby && state) {
    for (const b of document.querySelectorAll('#games button')) b.setAttribute('aria-pressed', b.dataset.game === state.game);
    $('#cpu').hidden = Boolean(state.opp?.connected && !state.opp.cpu);
    for (const b of document.querySelectorAll('#cpu button')) b.setAttribute('aria-pressed', b.dataset.level === state.opp?.cpu);
    const [main, more] = HOWTO[state.game];
    setText($('#howto b'), main);
    setText($('#howto span'), more);
    $('#ready').setAttribute('aria-pressed', state.ready);
    setText($('#ready'), state.ready ? '準備好了,等對手(點一下取消)' : '準備');
  } else if (state) {
    buildKeys(state.game);
    $('#aim').hidden = !['aim', 'paddle'].includes(layout);
    $('#aim').classList.toggle('idle', layout === 'aim' ? !state.turn : used);
    setText($('#aim span'), layout === 'aim' ? '按住瞄準,放開射出' : '手指在這裡滑動');
    $('#vitals').hidden = state.game !== 'boxing';
    if (state.turn && !myTurn && state.phase === 'play') { aim = { x: 0, y: 0 }; buzz(80); } // 輪到自己,震一下提醒
    myTurn = Boolean(state.turn);
  }
}
for (const b of document.querySelectorAll('#games button')) b.onclick = () => input({ k: 'pick', game: b.dataset.game });
for (const b of document.querySelectorAll('#cpu button')) b.onclick = () => input({ k: 'cpu', level: b.dataset.level });
$('#ready').onclick = () => { buzz(20); input({ k: 'ready', on: !state?.ready }); };

// ---- 實體按鈕:手指碰到就觸發,不等放開;可以同時按好幾顆 ----
const pressed = new Map(); // pointerId → 按鈕
let built = '';

function buildKeys(game) {
  if (built === game) return;
  release();
  built = game;
  const box = $('#keys');
  box.dataset.game = game;
  box.hidden = !KEYS[game];
  box.replaceChildren(...(KEYS[game] ?? []).map(([id, label, pad, g, big]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.key = id;
    b.className = big ? 'key big' : 'key';
    b.textContent = label;
    b.style.gridArea = id;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (pressed.has(e.pointerId)) return;
      try { b.setPointerCapture(e.pointerId); } catch {}
      pressed.set(e.pointerId, b);
      b.classList.add('on');
      buzz(12);
      if (g === 'hold') input({ k: 'hold', pad, on: true });
      else input({ k: 'gesture', pad, g: g === 'back' ? (slot ? 'right' : 'left') : g });
    });
    const up = (e) => {
      if (pressed.get(e.pointerId) !== b) return;
      pressed.delete(e.pointerId);
      if ([...pressed.values()].includes(b)) return;
      b.classList.remove('on');
      if (g === 'hold') input({ k: 'hold', pad, on: false });
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, up);
    return b;
  }));
}

/** 體感和鍵盤用:送出動作,並讓對應的按鈕也按下去一下。 */
function gesture(pad, g) {
  input({ k: 'gesture', pad, g });
  buzz(10);
  const key = KEYS[state?.game]?.find((k) => k[2] === pad && k[3] === g)?.[0], el = key && $(`[data-key="${key}"]`);
  if (!el) return;
  el.classList.add('on');
  setTimeout(() => el.classList.remove('on'), 90);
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
  if (state?.layout === 'paddle') {
    if (finger) return;
    try { aimEl.setPointerCapture(e.pointerId); } catch {}
    used = true;
    aimEl.classList.add('idle');
    moveFinger(e);
    if (state.serving) { buzz(12); input({ k: 'gesture', pad: 'r', g: 'tap' }); }
    return;
  }
  if (touch || !state?.turn || state.phase !== 'play') return;
  try { aimEl.setPointerCapture(e.pointerId); } catch {}
  touch = { id: e.pointerId, x: e.clientX, y: e.clientY, from: { ...aim }, trail: [] };
  aimEl.classList.add('on');
  input({ k: 'aim', ...aim });
});
aimEl.addEventListener('pointermove', (e) => {
  if (state?.layout === 'paddle') { if (!finger || finger.id === e.pointerId) moveFinger(e); return; } // 一直按著沒放的手指也認得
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
  aimEl.addEventListener(type, (e) => { if (finger?.id === e.pointerId) finger = null; if (touch?.id === e.pointerId) endAim(type !== 'pointerup'); });
}

function release() {
  finger = null;
  endAim(true);
  if ([...pressed.values()].some((b) => b.dataset.key === 'guard')) input({ k: 'hold', pad: 'l', on: false });
  for (const b of pressed.values()) b.classList.remove('on');
  pressed.clear();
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
  } catch (err) {
    console.error(err);
    setText($('#wait'), '這支手機無法顯示比賽畫面。看大螢幕,按鈕照常使用');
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
  const live = state?.phase === 'play', ready = live && view.stage.ready === slot;
  $('[data-key="swing"]')?.classList.toggle('now', ready);
  if (g?.id === 'pingpong') {
    if (view.stage.mine) sendPaddle(view.stage.mine.w);
    if (ready && !ticked) buzz(8); // 圈圈合上,輕震一下
    ticked = ready;
    const { next } = g.players[slot];
    $('[data-key="high"]')?.classList.toggle('now', next === 'lob');
    $('[data-key="short"]')?.classList.toggle('now', next === 'drop');
  }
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
  if (!a || a.x === null || !g || state?.phase !== 'play' || state.game !== 'badminton') return;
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
  if ($('#play').hidden || !state || state.layout === 'lobby') return;
  const on = e.type === 'keydown';
  if (e.repeat) return;
  if (on && KEYMAP[e.code]) { e.preventDefault(); gesture(...KEYMAP[e.code]); }
  if (e.code === 'ShiftLeft' && state.layout === 'fists') input({ k: 'hold', pad: 'l', on });
}
addEventListener('keydown', onKey);
addEventListener('keyup', onKey);
