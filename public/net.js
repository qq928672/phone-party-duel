// WebSocket 連線:自動重連 + 心跳(Wi-Fi 斷掉時瀏覽器常常不會主動通知)。
export function connect({ hello, onMessage, onStatus, onGone }) {
  let ws = null, retry = 0, timer = 0, waiting = 0, stopped = false;

  function open() {
    clearTimeout(timer);
    waiting = 0;
    const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws = sock;
    sock.onopen = () => { retry = 0; onStatus?.(true); send(hello()); };
    sock.onmessage = (e) => {
      if (ws !== sock) return;
      waiting = 0;
      const msg = JSON.parse(e.data);
      if (msg.t !== 'pong') onMessage(msg);
    };
    sock.onclose = (e) => {
      if (ws !== sock) return;
      ws = null;
      onStatus?.(false);
      if (e.code === 4001 || e.code === 4002) { stopped = true; onGone?.(e.code); return; } // 被取代 / 房間關閉
      if (!stopped) timer = setTimeout(open, Math.min(3000, 400 * 2 ** retry++));
    };
  }

  function drop() {
    const old = ws;
    if (old) { old.onclose = null; ws = null; old.close(); }
    onStatus?.(false);
    open();
  }

  function send(msg) {
    if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
  }

  const beat = setInterval(() => {
    if (ws?.readyState !== 1) return;
    if (++waiting > 2) return drop();
    send({ t: 'ping' });
  }, 3000);

  const wake = () => { if (!document.hidden && !stopped && !ws) open(); };
  document.addEventListener('visibilitychange', wake);
  open();
  return {
    send,
    close() {
      stopped = true;
      clearInterval(beat);
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      if (ws) { ws.onclose = null; ws.close(); ws = null; }
    },
  };
}
