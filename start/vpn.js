'use strict';
/* Volt VPN – Erde: auf ein Land tippen, „Bestätigen“, verbunden (elektron://start/vpn.html) */
{
  const { api, el } = window.ui;
  const $ = (id) => document.getElementById(id);
  const W = window.VOLT_WORLD;
  const DEG = Math.PI / 180;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const names = (() => { try { return new Intl.DisplayNames([document.documentElement.lang || 'de'], { type: 'region' }); } catch { return null; } })();
  const nameOf = (code) => { try { return (names && names.of(code.toUpperCase())) || code.toUpperCase(); } catch { return code.toUpperCase(); } };
  const flagOf = (code) => String.fromCodePoint(...[...code.toUpperCase()].map(c => 0x1F1E6 + c.charCodeAt(0) - 65));

  let S = { status: 'off', percent: 0, location: 'auto', countries: [] };
  let vpnSet = new Set();      // Länder mit Tor-Ausgang (aus vpn.js)
  let selected = null;         // gewähltes Land (noch nicht bestätigt)

  // ---------------------------------------------------------------- Erde zeichnen
  const cv = $('globe'), cx2d = cv.getContext('2d');
  let w = 0, h = 0, dpr = 1, R = 0;
  let lon0 = -14, lat0 = 30, zoom = 1;          // Blick auf Europa
  let vLon = 0, vLat = 0;                       // Schwung nach dem Ziehen
  let target = null;                            // Animation zu einem Land
  let idleSince = performance.now();
  let accent = '#ff2b4e';

  function resize() {
    const r = cv.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = r.width; h = r.height;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    R = Math.min(w, h) * 0.42 * zoom;
  }
  new ResizeObserver(resize).observe(cv);

  // Orthografische Projektion: Breite/Länge → Bildschirm (+ Tiefe, > 0 = sichtbar)
  function project(lat, lon) {
    const p = lat * DEG, l = (lon - lon0) * DEG, p0 = lat0 * DEG;
    const cosp = Math.cos(p);
    const depth = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * cosp * Math.cos(l);
    return { x: w / 2 + R * cosp * Math.sin(l), y: h / 2 - R * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * cosp * Math.cos(l)), depth };
  }

  function draw(now) {
    const ctx = cx2d;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const cxm = w / 2, cym = h / 2;

    // Leuchten um die Erde
    const glow = ctx.createRadialGradient(cxm, cym, R * 0.9, cxm, cym, R * 1.22);
    glow.addColorStop(0, hexA(accent, 0.16));
    glow.addColorStop(1, hexA(accent, 0));
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cxm, cym, R * 1.22, 0, Math.PI * 2); ctx.fill();

    // Kugel
    const g = ctx.createRadialGradient(cxm - R * 0.35, cym - R * 0.4, R * 0.1, cxm, cym, R);
    g.addColorStop(0, '#1b2034'); g.addColorStop(1, '#0a0c14');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cxm, cym, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = hexA(accent, 0.35); ctx.lineWidth = 1; ctx.stroke();

    // Festland als Punkte
    const L = W.LAND, ds = Math.max(1.5, R / 165);
    for (let i = 0; i < L.length; i += 2) {
      const p = project(L[i] / 10, L[i + 1] / 10);
      if (p.depth <= 0.02) continue;
      ctx.fillStyle = `rgba(170,182,215,${(0.3 + 0.6 * p.depth).toFixed(3)})`;
      ctx.fillRect(p.x - ds / 2, p.y - ds / 2, ds, ds);
    }

    // Länder: grau = ohne Tor-Ausgang, leuchtend = wählbar
    const pulse = reduce ? 0.5 : (Math.sin(now / 380) + 1) / 2;
    hits = [];
    for (const [code, [lat, lon]] of Object.entries(W.COUNTRIES)) {
      const p = project(lat, lon);
      if (p.depth <= 0.05) continue;
      const vpn = vpnSet.has(code);
      const isSel = selected === code;
      const isOn = (S.status === 'on' || S.status === 'connecting') && S.location === code;
      if (!vpn) {
        ctx.fillStyle = `rgba(120,125,150,${(0.25 + 0.45 * p.depth).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, Math.PI * 2); ctx.fill();
        hits.push({ code, x: p.x, y: p.y, vpn: false });
        continue;
      }
      const r = (isSel || isOn ? 6 : 4.2) * Math.min(1.3, 0.7 + zoom * 0.3);
      const col = isOn && S.status === 'on' ? '#4ade80' : accent;
      ctx.shadowColor = col; ctx.shadowBlur = 12 * p.depth;
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.4 + 0.6 * p.depth;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      if (isSel || isOn) {
        ctx.strokeStyle = col; ctx.lineWidth = 2;
        ctx.globalAlpha = (0.9 - pulse * 0.6) * p.depth;
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 5 + pulse * 9, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      hits.push({ code, x: p.x, y: p.y, vpn: true });
    }
    placeBubble();
  }
  let hits = [];

  function hexA(hex, a) {
    const n = parseInt(String(hex).replace('#', ''), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  }

  // ---------------------------------------------------------------- Bewegen
  function loop(now) {
    if (target) {
      let d = ((target.lon - lon0 + 540) % 360) - 180;
      lon0 += d * 0.12; lat0 += (target.lat - lat0) * 0.12;
      if (Math.abs(d) < 0.05 && Math.abs(target.lat - lat0) < 0.05) target = null;
    } else if (!dragging) {
      lon0 += vLon; lat0 = Math.max(-70, Math.min(80, lat0 + vLat));
      vLon *= 0.94; vLat *= 0.94;
      // Langsam drehen, wenn nichts passiert
      if (!reduce && !selected && now - idleSince > 2500 && Math.abs(vLon) < 0.01) lon0 += 0.06;
    }
    draw(now);
    requestAnimationFrame(loop);
  }

  function flyTo(code) {
    const c = W.COUNTRIES[code];
    if (!c) return;
    target = { lat: Math.max(-60, Math.min(70, c[0])), lon: c[1] };
  }

  let dragging = false, moved = 0, last = null, pinch = null;
  const pts = new Map();
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragging = true; moved = 0; last = { x: e.clientX, y: e.clientY, t: performance.now() };
    target = null; vLon = vLat = 0; idleSince = performance.now();
    cv.classList.add('drag');
  });
  cv.addEventListener('pointermove', (e) => {
    if (!dragging) { hover(e); return; }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) setZoom(zoom * d / pinch);
      pinch = d; moved += 10;
      return;
    }
    const dx = e.clientX - last.x, dy = e.clientY - last.y;
    moved += Math.abs(dx) + Math.abs(dy);
    const k = 180 / (Math.PI * R);
    lon0 -= dx * k; lat0 = Math.max(-70, Math.min(80, lat0 + dy * k));
    const dt = Math.max(1, performance.now() - last.t);
    vLon = -dx * k * 16 / dt; vLat = dy * k * 16 / dt;
    last = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  const end = (e) => {
    pts.delete(e.pointerId);
    if (pts.size) return;
    pinch = null;
    cv.classList.remove('drag');
    if (dragging && moved < 6) click(e);
    dragging = false; idleSince = performance.now();
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.1 : 0.9)); }, { passive: false });
  function setZoom(z) { zoom = Math.max(0.7, Math.min(3.2, z)); R = Math.min(w, h) * 0.42 * zoom; }

  function nearest(x, y, onlyVpn) {
    const r = cv.getBoundingClientRect();
    const px = x - r.left, py = y - r.top;
    let best = null, bd = Infinity;
    for (const hp of hits) {
      if (onlyVpn && !hp.vpn) continue;
      const d = Math.hypot(hp.x - px, hp.y - py);
      if (d < bd) { bd = d; best = hp; }
    }
    return best && { ...best, dist: bd };
  }

  let hoverCode = null;
  function hover(e) {
    const n = nearest(e.clientX, e.clientY, true);
    const code = n && n.dist < 16 ? n.code : null;
    cv.classList.toggle('point', !!code);
    hoverCode = code;
  }
  cv.addEventListener('pointerleave', () => { hoverCode = null; });

  function click(e) {
    const n = nearest(e.clientX, e.clientY, true);
    if (n && n.dist < 22) { choose(n.code); return; }
    const any = nearest(e.clientX, e.clientY, false);
    if (any && any.dist < 14) toast(`In ${nameOf(any.code)} gibt es keine Tor-Ausgänge – wähle einen leuchtenden Punkt.`);
  }

  // Name über dem Punkt (Maus darüber oder gewählt)
  function placeBubble() {
    const b = $('bubble');
    const code = hoverCode || selected || ((S.status === 'on' || S.status === 'connecting') && S.location !== 'auto' ? S.location : null);
    const hp = code && hits.find(x => x.code === code);
    if (!hp) { b.hidden = true; return; }
    b.hidden = false;
    b.style.left = hp.x + 'px'; b.style.top = hp.y + 'px';
    const key = code + '|' + S.status;
    if (b.dataset.key !== key) {
      b.dataset.key = key;
      b.replaceChildren(flagOf(code) + ' ' + nameOf(code));
      if (S.location === code && S.status === 'on') b.append(el('small', null, 'verbunden'));
    }
  }

  // ---------------------------------------------------------------- Auswählen und bestätigen
  function choose(code) {
    selected = code;
    flyTo(code);
    $('sheet-flag').textContent = code === 'auto' ? '⚡' : flagOf(code);
    $('sheet-name').textContent = code === 'auto' ? 'Schnellster Standort' : nameOf(code);
    const already = S.location === code && S.status === 'on';
    $('sheet-sub').textContent = already ? 'Damit bist du gerade verbunden' : code === 'auto' ? 'Tor wählt den schnellsten Ausgang · kostenlos' : 'Kostenlos über das Tor-Netzwerk';
    $('sheet-ok').textContent = already ? 'Neu verbinden' : 'Bestätigen';
    $('sheet').hidden = false;
    $('hint').hidden = true;
    renderChips();
    $('sheet-ok').focus();
  }
  function closeSheet() { selected = null; $('sheet').hidden = true; $('hint').hidden = false; renderChips(); }
  $('sheet-cancel').addEventListener('click', closeSheet);
  $('sheet-ok').addEventListener('click', async () => {
    const code = selected;
    closeSheet();
    try { await api.invoke('vpn.connect', code); } catch { toast('VPN konnte nicht gestartet werden'); }
  });
  $('fast').addEventListener('click', () => choose('auto'));
  $('off').addEventListener('click', () => api.invoke('vpn.off').catch(() => {}));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('sheet').hidden) closeSheet(); });

  function renderChips() {
    const box = $('chips');
    box.replaceChildren(...S.countries.filter(([c]) => c !== 'auto').map(([code]) => {
      const b = el('button', 'chip');
      b.type = 'button';
      if (selected === code) b.classList.add('sel');
      if (S.location === code && S.status === 'on') b.classList.add('on');
      b.append(el('span', 'f', flagOf(code)), nameOf(code));
      b.addEventListener('click', () => { choose(code); window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); });
      return b;
    }).sort((a, b) => a.textContent.localeCompare(b.textContent, 'de')));
  }

  // ---------------------------------------------------------------- Status
  function render() {
    vpnSet = new Set(S.countries.map(([c]) => c).filter(c => c !== 'auto'));
    const st = $('status');
    st.className = 'status ' + S.status;
    const where = S.location === 'auto' ? 'Schnellster Standort' : `${flagOf(S.location)} ${nameOf(S.location)}`;
    $('status-text').textContent =
      !S.available ? 'VPN fehlt in dieser Installation'
      : S.status === 'on' ? `Verbunden – ${where}`
      : S.status === 'connecting' ? `Verbinde mit ${where} … ${S.percent || 0} %`
      : S.status === 'error' ? `Fehler: ${S.error || 'unbekannt'}`
      : S.blocking ? 'Aus – Internet gesperrt (Notausschalter)' : 'Nicht verbunden';
    $('progress').hidden = S.status !== 'connecting';
    $('progress-bar').style.width = (S.percent || 0) + '%';
    $('off').hidden = !(S.status === 'on' || S.status === 'connecting');
    $('fast').classList.toggle('active', S.location === 'auto' && S.status === 'on');
    $('kill').textContent = S.killSwitch ? 'Notausschalter ist an: Bricht das VPN ab, geht nichts über deine echte Adresse ins Internet.' : '';
    renderChips();
  }

  let toastTimer = 0;
  function toast(msg) {
    const b = $('bubble');
    $('hint').textContent = msg;
    $('hint').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('hint').textContent = 'Erde drehen · auf einen leuchtenden Punkt tippen'; }, 3500);
    void b;
  }

  async function refresh() {
    try { S = await api.invoke('vpn.state'); } catch { return; }
    render();
  }
  api.on('vpn-status', (st) => { S = { ...S, ...st }; render(); });
  api.invoke('look').then(l => { if (l && /^#[0-9a-f]{6}$/i.test(l.accent)) { accent = l.accent; document.documentElement.style.setProperty('--accent', accent); } }).catch(() => {});
  api.on('look-changed', () => api.invoke('look').then(l => { if (l && l.accent) { accent = l.accent; document.documentElement.style.setProperty('--accent', accent); } }).catch(() => {}));

  resize();
  refresh().then(() => { if (S.location && S.location !== 'auto' && S.status === 'on') flyTo(S.location); });
  requestAnimationFrame(loop);
}
