import { connect } from './net.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const KEY = 'duel-seat'; // sessionStorage:重新整理或鎖屏後能拿回原本的位子
const SWIPE = 34; // 滑動多少像素算揮拍
const HOLD = 170; // 按多久算舉手防禦(毫秒)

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
      } else if (msg.t === 'state') { state = msg.d; render(); }
      else if (msg.t === 'fx') buzz(msg.d?.buzz);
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
  pingpong: ['滑一下就揮拍', '走位自動,抓準時機就好。\n想變化:往上滑是高球,往下滑是短球'],
  badminton: ['滑一下就揮拍', '跑位和起跳都自動。\n想變化:往上滑是高遠球,往下滑是小球'],
  boxing: ['點 = 出拳,按住 = 防禦', '左邊左拳,右邊右拳。\n想變化:上滑是重拳,下滑打肚子,往後滑是閃躲'],
  darts: ['按住瞄準,放開射出', '拖曳移動準心,準心晃到目標上的瞬間放開。\n圈圈變白時最穩,撐太久會抖'],
};
const PADS = {
  swing: { r: ['滑一下', '揮拍'] },
  aim: { r: ['按住瞄準', '放開射出'] },
  fists: { l: ['左拳', '點:出拳\n按住:防禦'], r: ['右拳', '點:重一點\n按住:防禦'] },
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
  if ($('#pads').hidden !== inLobby || $('#pads').dataset.layout !== layout) release();
  $('#pads').hidden = inLobby;
  $('#motion').hidden = !(canMotion && !motionOn && state && ['pingpong', 'badminton'].includes(state.game));
  if (inLobby && state) {
    for (const b of document.querySelectorAll('#games button')) b.setAttribute('aria-pressed', b.dataset.game === state.game);
    $('#cpu').hidden = Boolean(state.opp?.connected && !state.opp.cpu);
    for (const b of document.querySelectorAll('#cpu button')) b.setAttribute('aria-pressed', b.dataset.level === state.opp?.cpu);
    const [main, more] = HOWTO[state.game];
    setText($('#howto b'), main);
    setText($('#howto span'), more);
    $('#ready').setAttribute('aria-pressed', state.ready);
    setText($('#ready'), state.ready ? '準備好了,等對手(點一下取消)' : '準備');
  } else if (PADS[layout]) {
    $('#pads').dataset.layout = layout;
    $('#pads').classList.toggle('idle', state.turn === false);
    if (state.turn && !myTurn && state.phase === 'play') { aim = { x: 0, y: 0 }; buzz(80); } // 輪到自己,震一下提醒
    myTurn = Boolean(state.turn);
    for (const pad of document.querySelectorAll('.pad')) {
      const text = PADS[layout][pad.dataset.pad];
      if (text) { setText(pad.children[0], text[0]); setText(pad.children[1], text[1]); }
    }
  }
}
for (const b of document.querySelectorAll('#games button')) b.onclick = () => input({ k: 'pick', game: b.dataset.game });
for (const b of document.querySelectorAll('#cpu button')) b.onclick = () => input({ k: 'cpu', level: b.dataset.level });
$('#ready').onclick = () => { buzz(20); input({ k: 'ready', on: !state?.ready }); };

// ---- 觸控:一塊板子同時只認一根手指 ----
const touches = { l: null, r: null };
const padEl = { l: $('.pad[data-pad="l"]'), r: $('.pad[data-pad="r"]') };

function gesture(pad, g) {
  input({ k: 'gesture', pad, g });
  buzz(10);
  const el = padEl[pad];
  el.classList.add('hit');
  setTimeout(() => el.classList.remove('hit'), 90);
}

// 飛鏢準心:-1..1,拖曳是相對移動,手指不必按在特定位置
let aim = { x: 0, y: 0 }, myTurn = false, aimSent = 0;
function down(e) {
  const pad = e.currentTarget.dataset.pad, el = padEl[pad];
  e.preventDefault();
  if (touches[pad]) return;
  try { el.setPointerCapture(e.pointerId); } catch {}
  const t = { id: e.pointerId, x: e.clientX, y: e.clientY, done: false, held: false, timer: 0 };
  touches[pad] = t;
  el.classList.add('on');
  if (state?.layout === 'aim') {
    t.aim = state.turn && state.phase === 'play';
    t.from = { ...aim };
    t.trail = [];
    if (t.aim) input({ k: 'aim', ...aim });
    else t.done = true;
  } else if (state?.layout === 'fists') {
    t.timer = setTimeout(() => { t.held = true; input({ k: 'hold', pad, on: true }); }, HOLD);
  }
}

function move(e) {
  const pad = e.currentTarget.dataset.pad, t = touches[pad];
  if (!t || t.id !== e.pointerId) return;
  const dx = e.clientX - t.x, dy = e.clientY - t.y, len = Math.hypot(dx, dy);
  if (t.aim) {
    const box = padEl[pad].getBoundingClientRect(), k = Math.min(box.width, box.height) * 0.64, lim = (n) => Math.round(Math.max(-1, Math.min(1, n)) * 1000) / 1000;
    aim = { x: lim(t.from.x + dx / k), y: lim(t.from.y - dy / k) };
    const now = performance.now();
    t.trail.push({ now, py: e.clientY, ...aim });
    if (t.trail.length > 30) t.trail.shift();
    if (now - aimSent > 25) { aimSent = now; input({ k: 'aim', ...aim }); }
  } else if (!t.done && len > SWIPE) {
    t.done = true;
    clearTimeout(t.timer);
    if (t.held) { t.held = false; input({ k: 'hold', pad, on: false }); }
    gesture(pad, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  }
}

function end(pad, cancelled) {
  const t = touches[pad];
  if (!t) return;
  touches[pad] = null;
  clearTimeout(t.timer);
  padEl[pad].classList.remove('on');
  if (t.aim) {
    if (cancelled) return input({ k: 'hold', pad, on: false });
    // 往上甩著放開也可以:取甩動之前的準心,才不會射偏
    const now = performance.now(), before = t.trail.findLast((p) => now - p.now > 120), last = t.trail.at(-1);
    if (before && last && before.py - last.py > 60) aim = { x: before.x, y: before.y };
    input({ k: 'aim', ...aim });
    input({ k: 'throw' });
    buzz(25);
  } else if (t.held) input({ k: 'hold', pad, on: false });
  else if (!t.done && !cancelled) gesture(pad, 'tap');
}
function release() { end('l', true); end('r', true); }

for (const el of Object.values(padEl)) {
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    el.addEventListener(type, (e) => { if (touches[el.dataset.pad]?.id === e.pointerId) end(el.dataset.pad, type !== 'pointerup'); });
  }
}
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });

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
  if (!a || a.x === null || !g || state?.phase !== 'play' || !['pingpong', 'badminton'].includes(state.game)) return;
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
