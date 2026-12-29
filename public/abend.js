'use strict';
/*
 * Spieleabend: Runde zusammenstellen, Spiele auswählen, Zwischenstand und Gesamtsieger.
 * Die Spiele selbst laufen auf ihren eigenen Seiten, der Wechsel dorthin steht in gemeinsam.js.
 */
const A = AREGELN;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const liste = (n) => n.join(', ').replace(/, ([^,]+)$/, ' und $1');
let session = null; try { session = JSON.parse(sessionStorage.getItem('abend')); } catch { /* privat */ }
const saved = lies('abend');
const sess = (s) => { session = s; try { if (s) sessionStorage.setItem('abend', JSON.stringify(s)); else sessionStorage.removeItem('abend'); } catch { /* privat */ } };

/* ---------- Verbindung ---------- */
let ws = null, state = null, retry = 0, wanted = false, lastPong = 0, retryTimer = null;
const outbox = [];
function connect(first) {
  wanted = true; clearTimeout(retryTimer);
  if (first) outbox.push(first);
  if (ws && ws.readyState <= 1) { flush(); return; }
  const sock = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  sock.onopen = () => {
    retry = 0; lastPong = Date.now(); $('offline').hidden = true;
    if (session && !outbox.some((m) => ['create', 'join', 'resume'].includes(m.type))) outbox.unshift({ type: 'resume', spiel: 'abend', code: session.code, token: session.token });
    if (konto) outbox.unshift({ type: 'hallo', key: konto.key });
    flush();
  };
  sock.onmessage = (e) => { lastPong = Date.now(); receive(JSON.parse(e.data)); };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null; if (!wanted) return;
    outbox.length = 0;
    if (session) { $('offline').hidden = false; retryTimer = setTimeout(() => connect(), Math.min(8000, 500 * 2 ** retry++)); }
    else { wanted = false; goHome('Keine Verbindung zum Server. Probier es gleich noch einmal.'); }
  };
}
function flush() { if (ws && ws.readyState === 1) while (outbox.length) ws.send(JSON.stringify(outbox.shift())); }
function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
setInterval(() => { if (!ws || ws.readyState !== 1) return; if (Date.now() - lastPong > 45000) { ws.close(); return; } send({ type: 'ping' }); }, 15000);
function wake() { if (document.hidden || !wanted) return; if (!ws) { retry = 0; connect(); } else send({ type: 'ping' }); }
document.addEventListener('visibilitychange', wake); addEventListener('online', wake);

function receive(m) {
  if (Abend.weiche(m)) return;
  switch (m.type) {
    case 'joined': {
      const s = { code: m.code, token: m.token, name: (konto && konto.name) || $('in-name').value.trim() || (session || saved || {}).name };
      sess(s); merke('abend', s); const f = lies('wizard-figur'); if (f) send({ type: 'figur', id: f }); break;
    }
    case 'state': Abend.weg(); state = m; render(); break;
    case 'notice': if (m.kind === 'away' || !(state && state.lauf)) toast({ away: `${m.name} ist weg.`, back: `${m.name} ist wieder da.` }[m.kind] || ''); break;
    case 'konto': if (!m.gestoert && konto) { if (!m.name) setKonto(null); else if (m.name !== konto.name) setKonto({ ...konto, name: m.name }); } break;
    case 'claimWait': {
      const d = $('dlg-claim'), b = el('button', 'btn', 'Abbrechen'); b.onclick = () => { send({ type: 'cancelClaim' }); d.close(); };
      d.replaceChildren(el('h2', '', 'Kurz warten'), el('p', '', `${m.partner} muss bestätigen, dass du es bist.`), b); if (!d.open) d.showModal(); break;
    }
    case 'error': if (m.home) { goHome(m.message); if (m.pin) { $('lg-name').value = $('in-name').value.trim(); $('btn-person').click(); } } else { toast(m.message, 3500); if (state) render(); } break;
    case 'anderesSpiel': location.href = `/${m.spiel}?tisch=${m.code}`; break;
    case 'replaced': wanted = false; ws = null; goHome('Du bist jetzt in einem anderen Fenster dabei.', true); break;
  }
}

/* ---------- Anfang ---------- */
function show(id) { for (const s of ['home', 'lobby', 'stand']) $(s).hidden = s !== id; }
function goHome(msg, behalten) { for (const d of document.querySelectorAll('dialog[open]')) d.close(); if (session && !behalten) merke('abend', null); sess(null); state = null; $('btn-resume').hidden = true; $('offline').hidden = true; show('home'); $('home-msg').textContent = msg || ''; }
function zeigKonto() { $('gast').hidden = !!konto; $('angemeldet').hidden = !konto; $('in-name').disabled = !!konto; if (konto) $('home-name').textContent = $('in-name').value = konto.name; }
document.addEventListener('konto', () => { zeigKonto(); if (!session && ws) { wanted = false; const s = ws; ws = null; s.close(); } });
const urlCode = (new URLSearchParams(location.search).get('tisch') || '').toUpperCase().slice(0, 5);
$('in-code').value = urlCode; $('in-name').value = (saved || lies('watten') || lies('stiche') || {}).name || ''; zeigKonto();
if (urlCode) { $('btn-join').classList.add('primary'); $('btn-create').classList.remove('primary'); }
$('btn-login').onclick = () => { $('lg-name').value = $('in-name').value.trim(); $('btn-person').click(); };
$('form-home').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = konto ? konto.name : $('in-name').value.trim(), code = $('in-code').value.trim();
  const join = (e.submitter ? e.submitter.value : code ? 'join' : 'create') === 'join' || (document.activeElement === $('in-code') && code);
  if (join && code.length !== 5) { $('home-msg').textContent = 'Der Einladungscode hat fünf Buchstaben.'; return; }
  $('home-msg').textContent = 'Verbinde …'; sess(null);
  connect({ type: join ? 'join' : 'create', spiel: 'abend', name, avatar: lies('watten-figur'), ...(join ? { code } : {}) });
});
$('btn-resume').onclick = () => { $('home-msg').textContent = 'Verbinde …'; connect({ type: 'resume', spiel: 'abend', code: saved.code, token: saved.token }); session = saved; };

/* ---------- Runde und Spielauswahl ---------- */
const bild = (id) => {
  const b = $('bild-' + id).content.firstElementChild.cloneNode(true), k = b.querySelector('.karten'), html = (c) => (id === 'stiche' ? WKarten.html(c) : Cards.svg(c));
  k.innerHTML = k.dataset.karten.split(' ').map(html).join('');
  const n = b.querySelector('.name'); if (id === 'stiche') { if (WREGELN.NAME !== 'Wizard') n.replaceWith(el('strong', 'name', WREGELN.NAME)); else n.alt = WREGELN.NAME; }
  return b;
};
const ZAHL = ['', '', 'zweit', 'dritt', 'viert', 'fünft', 'sechst', 'siebt', 'acht'];
const nm = (i) => state.players[i].name;
const teams = (o) => (o.length === 4 ? `${nm(o[0])} und ${nm(o[2])} gegen ${nm(o[1])} und ${nm(o[3])}` : '');
const wahl = (x) => send({ type: 'wahl', wahl: { ...state.wahl, ...x } });

function render() {
  renderClaims();
  if (!state.lauf) { show('lobby'); renderLobby(); } else { if ($('dlg-avatar').open) $('dlg-avatar').close(); show('stand'); renderStand(); }
}
function renderLobby() {
  const leute = state.players.filter(Boolean), n = leute.length, w = state.wahl, chef = state.host, nein = A.passtNicht(w, n);
  document.title = 'Spieleabend'; $('lobby-code').textContent = state.code;
  $('plaetze').replaceChildren(...state.players.map((p, i) => {
    const ich = i === state.seat, d = el('div', `platz${p ? '' : ' frei'}${ich ? ' ich' : ''}`), b = el('button', 'sit');
    b.append(p ? Figuren.bild(p.avatar) : el('span', 'leer'), el('span', '', p ? p.name : 'Frei'));
    if (p) b.append(el('small', '', !p.online ? 'getrennt' : ich ? 'das bist du' : p.host ? 'Gastgeber' : ''));
    if (ich) { b.append(el('span', 'wahl', 'Figur wählen')); b.onclick = () => { renderFiguren(); $('dlg-avatar').showModal(); }; } else b.onclick = () => send({ type: 'seat', seat: i });
    d.append(b);
    if (p && p.bot && chef) { const r = el('button', 'rm', 'entfernen'); r.setAttribute('aria-label', `${p.name} entfernen`); r.onclick = () => send({ type: 'removeBot', seat: i }); d.append(r); }
    return d;
  }));
  if ($('dlg-avatar').open) renderFiguren();
  $('btn-bot').hidden = !chef || n >= A.MAX;
  const ps = leute.map((p) => p.name);
  $('partner').textContent = n === 4 && w.spiele.includes('watten') ? `Beim Watten: ${ps[0]} und ${ps[2]} gegen ${ps[1]} und ${ps[3]}${w.runden > 1 ? ', danach wechseln die Partner' : ''}. Zum Tauschen Platz antippen.` : 'Zum Tauschen Platz antippen.';

  const box = $('spielwahl');
  if (!box.children.length) for (const s of A.SPIELE) {
    const b = el('button', `kachel k-${s.id}`); b.type = 'button'; b.dataset.id = s.id; b.append(bild(s.id), el('span', 'haken'), el('small'));
    b.onclick = () => { const v = state.wahl.spiele; wahl({ spiele: v.includes(s.id) ? v.filter((x) => x !== s.id) : [...v, s.id] }); };
    box.append(b);
  }
  for (const b of box.children) {
    const s = A.spiel(b.dataset.id), an = w.spiele.includes(s.id);
    b.classList.toggle('aus', !an); b.setAttribute('aria-pressed', String(an)); b.disabled = !chef; b.querySelector('.haken').textContent = an ? 'Dabei' : 'Nicht dabei';
    b.querySelector('small').textContent = s.passt(n) ? '' : `nur ${s.leute}`;
  }
  const fokus = document.activeElement && document.activeElement.dataset.k;
  $('schalter').replaceChildren(...A.SCHALTER.filter((s) => !s.spiel || w.spiele.includes(s.spiel)).map((s) => {
    const d = el('div', 'schalter'), row = el('div', 'werte'); d.setAttribute('role', 'group'); d.setAttribute('aria-label', s.name); d.append(el('strong', '', s.name), row);
    for (const [v, name] of s.werte) { const b = el('button', `btn${w[s.id] === v ? ' an' : ''}`, name); b.type = 'button'; b.disabled = !chef; b.dataset.k = s.id + v; b.setAttribute('aria-pressed', String(w[s.id] === v)); b.onclick = () => wahl({ [s.id]: v }); row.append(b); }
    return d;
  }));
  if (fokus) { const b = document.querySelector(`[data-k="${fokus}"]`); if (b) b.focus(); }
  const plan = A.plan(w); $('ablauf').textContent = plan.length ? `Ablauf: ${plan.map((id) => A.spiel(id).name).join(', ')}.` : '';
  const grund = !w.spiele.length ? 'Wählt mindestens ein Spiel aus.' : n < 2 ? 'Lad Freunde ein oder setz Bots dazu.' : nein.length ? `${nein[0].name} geht nur ${nein[0].leute}, ihr seid ${n}. ${chef ? 'Nehmt es raus oder setzt Bots dazu.' : ''}` : '';
  $('btn-start').hidden = !chef; $('btn-start').disabled = !!grund; $('btn-start').textContent = grund ? 'Spieleabend starten' : `Zu ${ZAHL[n]} starten, ${plan.length} ${plan.length === 1 ? 'Spiel' : 'Spiele'}`;
  $('lobby-msg').textContent = grund || (chef ? '' : 'Der Gastgeber wählt die Spiele aus und startet.');
}
function renderFiguren() {
  const ich = state.players[state.seat], box = $('figuren'), oben = $('dlg-avatar').scrollTop;
  const teil = (titel, l, F, mein, vergeben, fn) => {
    const g = el('div', 'avatars'); box.append(el('h3', '', titel), g);
    for (const a of l) { const by = vergeben(a.id), b = el('button', `awahl${a.id === mein ? ' mein' : ''}`); b.type = 'button'; b.append(F.bild(a.id), el('span', '', by ? by.name : a.name)); b.disabled = !!by; b.setAttribute('aria-pressed', String(a.id === mein)); b.onclick = () => fn(a.id); g.append(b); }
  };
  const andere = (feld) => (id) => state.players.find((p, i) => p && i !== state.seat && !p.bot && p[feld] === id);
  box.replaceChildren();
  teil('Für Watten, Schwimmen und Schafkopf', ZEICHEN.AVATARE, Figuren, ich.avatar, andere('avatar'), (id) => { merke('watten-figur', id); send({ type: 'avatar', id }); });
  if (state.wahl.spiele.includes('stiche')) teil(`Für ${WREGELN.NAME}`, WREGELN.FIGUREN, WFiguren, ich.figur, andere('figur'), (id) => { merke('wizard-figur', id); send({ type: 'figur', id }); });
  $('dlg-avatar').scrollTop = oben;
}
$('btn-bot').onclick = () => send({ type: 'addBot' });
$('btn-start').onclick = () => send({ type: 'start' });
$('btn-leave').onclick = () => { send({ type: 'leave' }); goHome(); };
$('btn-copy').onclick = async () => {
  const link = `${location.origin}/?tisch=${state.code}`;
  try { await navigator.clipboard.writeText(link); $('btn-copy').textContent = 'Link kopiert'; } catch { prompt('Einladungslink zum Kopieren:', link); }
  setTimeout(() => { $('btn-copy').textContent = 'Einladungslink kopieren'; }, 2000);
};

/* ---------- Zwischenstand und Gesamtsieger ---------- */
let gefeiert = false;
function renderStand() {
  const l = state.lauf, n = state.players.length, st = A.stand(l.ergebnisse, n), platz = A.plaetze(st), me = state.seat, wer = (i) => (i === me ? 'Du' : nm(i));
  const vorn = st.map((_, i) => i).filter((i) => platz[i] === 1), ende = l.fertig;
  $('sieger').replaceChildren(...(ende && l.nr ? vorn.map((i) => Figuren.bild(state.players[i].avatar)) : []));
  $('stand-titel').textContent = !l.nr ? 'Es wurde noch nichts gespielt' : !ende ? `Zwischenstand nach ${l.nr} von ${l.plan.length} Spielen` : vorn.length > 1 ? `Geteilter Gesamtsieg: ${liste(vorn.map(wer))}` : vorn[0] === me ? 'Du hast den Spieleabend gewonnen!' : `${nm(vorn[0])} gewinnt den Spieleabend`;
  document.title = ende ? 'Endergebnis' : 'Zwischenstand';
  const kopf = el('tr'), body = el('tbody'); kopf.append(el('th', '', ''), el('th', 'person', 'Name'), ...l.ergebnisse.map((e) => el('th', 'je', A.spiel(e.spiel).name)), el('th', '', 'Gesamt'));
  for (const i of st.map((_, k) => k).sort((a, b) => st[b] - st[a])) {
    const tr = el('tr', `${i === me ? 'mein' : ''}${platz[i] === 1 && l.nr ? ' erster' : ''}`), t = el('td', 'person'), f = el('span', 'wer'); f.append(Figuren.bild(state.players[i].avatar), el('span', '', wer(i))); if (!state.players[i].online) f.append(el('small', '', 'getrennt')); t.append(f);
    tr.append(el('td', 'rang', `${platz[i]}.`), t, ...l.ergebnisse.map((e) => el('td', 'je', e.punkte[i])), el('td', 'gesamt', st[i])); body.append(tr);
  }
  const h = el('thead'); h.append(kopf); $('tabelle').replaceChildren(h, body); $('tabelle').className = l.ergebnisse.length > 1 ? 'viele' : '';
  const box = $('naechstes'), btn = (t, c, fn) => { const b = el('button', 'btn ' + c, t); b.onclick = fn; return b; };
  if (ende) {
    box.replaceChildren(...(state.host ? [btn('Neuer Spieleabend', 'primary wide', () => send({ type: 'toLobby' }))] : [el('p', 'msg', 'Der Gastgeber kann gleich einen neuen Spieleabend aufmachen.')]), btn('Runde verlassen', 'quiet', () => { send({ type: 'leave' }); goHome(); }));
    if (!gefeiert && l.nr) { gefeiert = true; Klang.play('gross'); }
  } else {
    gefeiert = false;
    const s = A.spiel(l.plan[l.nr]), k = el('div', `kachel k-${s.id} naechste`); k.append(bild(s.id));
    const danach = l.plan.slice(l.nr + 1).map((id) => A.spiel(id).name);
    box.replaceChildren(el('h2', '', 'Als Nächstes'), k, ...(s.id === 'watten' && teams(l.sitz) ? [el('p', 'teams', `${teams(l.sitz)}.`)] : []), btn(`${s.name} starten`, 'primary wide', (e) => { e.currentTarget.disabled = true; send({ type: 'start' }); }),
      el('p', 'hint', danach.length ? `Danach: ${danach.join(', ')}.` : 'Das ist das letzte Spiel für heute.'),
      ...(state.host ? [btn('Spieleabend jetzt beenden', 'quiet', () => { if (confirm('Spieleabend jetzt beenden? Es zählt der aktuelle Stand.')) send({ type: 'schluss' }); })] : []));
  }
}
function renderClaims() {
  const d = $('dlg-claim'), c = state.claims && state.claims[0];
  if (!c) { if (d.open) d.close(); return; }
  d.replaceChildren(el('h2', '', 'Wieder da?'), el('p', '', `Jemand möchte von einem neuen Gerät als ${c.name} weitermachen. Ist das wirklich ${c.name}?`));
  const row = el('div', 'btns');
  for (const [t, cl, ok] of [['Ja, reinlassen', 'primary', true], ['Nein', '', false]]) { const b = el('button', 'btn ' + cl, t); b.onclick = () => send({ type: 'claim', id: c.id, ok }); row.append(b); }
  d.append(row); if (!d.open) d.showModal();
}
WKarten.bereit.then(() => { $('spielwahl').replaceChildren(); if (state) render(); });

if (session) connect();
else if (saved && saved.token && (!urlCode || urlCode === saved.code)) { $('btn-resume').hidden = false; $('btn-resume').textContent = `Beim Spieleabend ${saved.code} weitermachen`; }
