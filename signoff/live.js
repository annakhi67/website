// Live channel between the deck and audience phones.
// Real mode: two free public MQTT brokers at once (HiveMQ + EMQX, WebSocket/TLS) — messages go to both, duplicates are dropped.
// Per-person events are "retained", so a reloaded deck still sees everyone's answers.
// Test mode (?mock): BroadcastChannel + localStorage inside one browser.
(function () {
  const BASE = 'signoff-annakhi67/q7m4/';
  const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
  const MOCK = new URLSearchParams(location.search).has('mock');
  const listeners = [];
  const seen = new Set();
  let status = 'idle', onStatus = () => {};
  const setStatus = (s) => { if (s !== status) { status = s; onStatus(s); } };
  const emit = (o) => {
    const key = [o.t, o.id || '', o.p || '', o.c || '', o.ts].join('|');
    if (seen.has(key)) return; seen.add(key);
    listeners.forEach((f) => { try { f(o); } catch (e) { console.warn(e); } });
  };
  function parse(txt) { try { return JSON.parse(txt); } catch (e) { return null; } }

  // ---------- mock ----------
  let bc = null;
  if (MOCK) { bc = new BroadcastChannel('signoff-mock'); bc.onmessage = (e) => emit(e.data); }
  function mockStore(o) {
    const a = JSON.parse(localStorage.getItem('signoff-mock-log') || '[]'); a.push(o);
    localStorage.setItem('signoff-mock-log', JSON.stringify(a.slice(-500)));
  }

  // ---------- mqtt ----------
  const clients = [];
  let connected = 0;
  function startMqtt() {
    if (MOCK || clients.length || !window.mqtt) return;
    BROKERS.forEach((url) => {
      const c = window.mqtt.connect(url, { connectTimeout: 8000, reconnectPeriod: 3000, keepalive: 30, clean: true,
        clientId: 'so_' + Math.random().toString(36).slice(2, 10) });
      c._up = false;
      c.on('connect', () => { if (!c._up) { c._up = true; connected++; } c.subscribe(BASE + '#', { qos: 0 }); setStatus('live'); });
      c.on('close', () => { if (c._up) { c._up = false; connected--; } if (!connected) setStatus('reconnecting'); });
      c.on('message', (topic, payload) => { const o = parse(payload.toString()); if (o && o.t) emit(o); });
      clients.push(c);
    });
  }
  function topicFor(o) {
    if (o.t === 'phase') return BASE + 'phase';
    return BASE + 'ev/' + o.t + '/' + (o.id || 'x');
  }
  async function send(obj) {
    obj.ts = obj.ts || Date.now();
    if (MOCK) { mockStore(obj); bc.postMessage(obj); emit(obj); return true; }
    startMqtt();
    const msg = JSON.stringify(obj);
    // wait up to 6 s for at least one broker
    for (let i = 0; i < 30 && !connected; i++) await new Promise((r) => setTimeout(r, 200));
    let ok = false;
    clients.forEach((c) => { if (c._up) { c.publish(topicFor(obj), msg, { qos: 0, retain: true }); ok = true; } });
    emit(obj);
    return ok;
  }
  function listen(cb) {
    listeners.push(cb);
    if (MOCK) { setStatus('live'); return; }
    startMqtt();
  }
  // retained messages arrive through listen(); history only matters in mock mode
  async function history(sinceSec) {
    if (MOCK) {
      const a = JSON.parse(localStorage.getItem('signoff-mock-log') || '[]');
      const t0 = Date.now() - sinceSec * 1000; return a.filter((o) => o.ts >= t0);
    }
    return [];
  }
  function deviceId() {
    let id = null;
    try { id = localStorage.getItem('signoff-id'); } catch (e) {}
    if (!id) { id = Math.random().toString(36).slice(2, 10); try { localStorage.setItem('signoff-id', id); } catch (e) {} }
    return id;
  }
  window.LIVE = { send, listen, history, deviceId, MOCK, get status() { return status; }, set onStatus(f) { onStatus = f; f(status); } };
})();
