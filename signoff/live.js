// Tiny live channel between the deck and audience phones.
// Real mode: ntfy.sh (free, no account). Test mode (?mock): BroadcastChannel + localStorage in one browser.
(function () {
  const TOPIC = 'signoff-annakhi67-live-q7m4';
  const BASE = 'https://ntfy.sh/' + TOPIC;
  const MOCK = new URLSearchParams(location.search).has('mock');
  const listeners = [];
  let bc = null;
  if (MOCK) {
    bc = new BroadcastChannel('signoff-mock');
    bc.onmessage = (e) => listeners.forEach((f) => f(e.data));
  }
  function mockStore(o) {
    const a = JSON.parse(localStorage.getItem('signoff-mock-log') || '[]'); a.push(o);
    localStorage.setItem('signoff-mock-log', JSON.stringify(a.slice(-500)));
  }
  async function send(obj) {
    obj.ts = Date.now();
    if (MOCK) { mockStore(obj); bc.postMessage(obj); listeners.forEach((f) => f(obj)); return true; }
    for (let i = 0; i < 3; i++) {
      try { const r = await fetch(BASE, { method: 'POST', body: JSON.stringify(obj) }); if (r.ok) return true; } catch (e) {}
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
    return false;
  }
  function parse(txt) { try { return JSON.parse(txt); } catch (e) { return null; } }
  let es = null, lastT = 0, status = 'idle', onStatus = () => {};
  function setStatus(s) { status = s; onStatus(s); }
  function listen(cb) {
    listeners.push(cb);
    if (MOCK) { setStatus('live'); return; }
    if (es) return;
    function open() {
      es = new EventSource(BASE + '/sse' + (lastT ? '?since=' + lastT : ''));
      es.onopen = () => setStatus('live');
      es.onerror = () => { setStatus('reconnecting'); if (es.readyState === 2) { es = null; setTimeout(open, 2000); } };
      es.onmessage = (e) => {
        const m = parse(e.data); if (!m || m.event !== 'message') return; if (m.time) lastT = m.time;
        const o = parse(m.message); if (o) listeners.forEach((f) => f(o));
      };
    };
    open();
  }
  // messages from the last `sinceSec` seconds (ntfy keeps ~12 h)
  async function history(sinceSec) {
    if (MOCK) {
      const a = JSON.parse(localStorage.getItem('signoff-mock-log') || '[]');
      const t0 = Date.now() - sinceSec * 1000; return a.filter((o) => o.ts >= t0);
    }
    try {
      const r = await fetch(BASE + '/json?poll=1&since=' + Math.max(1, Math.round(sinceSec)) + 's');
      const txt = await r.text();
      return txt.split('\n').map(parse).filter((m) => m && m.event === 'message').map((m) => parse(m.message)).filter(Boolean);
    } catch (e) { return []; }
  }
  function deviceId() {
    let id = null;
    try { id = localStorage.getItem('signoff-id'); } catch (e) {}
    if (!id) { id = Math.random().toString(36).slice(2, 10); try { localStorage.setItem('signoff-id', id); } catch (e) {} }
    return id;
  }
  window.LIVE = { send, listen, history, deviceId, MOCK, get status() { return status; }, set onStatus(f) { onStatus = f; } };
})();
