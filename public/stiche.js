'use strict';
/*
 * Oberfläche für das Stich-Ansage-Spiel. Alle Regeln und Karten verwaltet der Server; hier wird nur angezeigt.
 * Verbindung, Konto, Avatare, Emotes und Hinweise arbeiten wie in schwimmen.js.
 */
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const R = WREGELN;
const HOCH = 450 / 351;     // Höhe zu Breite einer Karte

document.title = R.NAME;
document.querySelectorAll('.spielname').forEach((x) => { x.textContent = R.NAME; });
WKarten.bereit.then(() => { ['B11', 'R12', 'Z1', 'G13', 'N1'].forEach((c, i) => { const d = el('div'); d.innerHTML = WKarten.html(c); d.style.transform = `rotate(${(i - 2) * 13}deg)`; $('fan').append(d); }); if (state) renderAll(); });

/* ---------- Speicher ---------- */
const store = {
  get(area, k) { try { return JSON.parse(window[area].getItem(k)); } catch { return null; } },
  set(area, k, v) { try { v == null ? window[area].removeItem(k) : window[area].setItem(k, JSON.stringify(v)); } catch { /* privat */ } },
};
let session = store.get('sessionStorage', 'stiche');     // dieser Tab
const saved = store.get('localStorage', 'stiche');       // dieses Gerät
const wattenName = (store.get('localStorage', 'watten') || {}).name;
let konto = store.get('localStorage', 'watten-konto');       // { name, key }, gilt für alle Spiele
function remember(s) { session = s; store.set('sessionStorage', 'stiche', s); store.set('localStorage', 'stiche', s); }

/* ---------- Verbindung ---------- */
let ws = null, state = null, retry = 0, wanted = false, lastPong = 0, retryTimer = null;
const outbox = [];

function connect(first) {
  wanted = true;
  clearTimeout(retryTimer);
  if (first) outbox.push(first);
  if (ws && ws.readyState <= 1) { flush(); return; }
  const sock = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  sock.onopen = () => {
    retry = 0; lastPong = Date.now();
    $('offline').hidden = true;
    if (session && !outbox.some((m) => ['create', 'join', 'resume'].includes(m.type))) outbox.unshift({ type: 'resume', spiel: 'stiche', code: session.code, token: session.token });
    if (konto) outbox.unshift({ type: 'hallo', key: konto.key });
    flush();
  };
  sock.onmessage = (e) => { lastPong = Date.now(); receive(JSON.parse(e.data)); };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    if (!wanted) return;
    outbox.length = 0;
    if (session) {
      $('offline').hidden = false;
      retryTimer = setTimeout(() => connect(), Math.min(8000, 500 * 2 ** retry++));
    } else { wanted = false; homeMsg('Keine Verbindung zum Server. Probier es gleich noch einmal.'); show('home'); }
  };
}
function flush() { if (ws && ws.readyState === 1) while (outbox.length) ws.send(JSON.stringify(outbox.shift())); }
function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
const act = (action) => { sicher = null; lock(); send({ type: 'act', action }); };
function lock() { document.querySelectorAll('#knoepfe button,#hand3 button,#dlg-runde button').forEach((b) => { b.disabled = true; }); }

setInterval(() => {
  if (!ws || ws.readyState !== 1) return;
  if (Date.now() - lastPong > 45000) { ws.close(); return; }
  send({ type: 'ping' });
}, 15000);
function wake() {
  if (document.hidden || !wanted) return;
  if (!ws) { retry = 0; connect(); } else send({ type: 'ping' });
}
document.addEventListener('visibilitychange', wake);
window.addEventListener('online', wake);

function receive(m) {
  if (Abend.weiche(m)) return;
  switch (m.type) {
    case 'joined': closeDialogs(); remember({ code: m.code, token: m.token, name: (konto && konto.name) || $('in-name').value.trim() || (session || saved || {}).name }); queue.length = 0; state = null; break;
    case 'state': Abend.zeig(m); queue.push(m); pump(); break;
    case 'notice': notice(m); break;
    case 'nudge':
      Klang.play('stups', true); toast('Du bist dran!', 2500);
      try { navigator.vibrate && navigator.vibrate([180, 90, 180]); } catch { /* nicht erlaubt */ }
      break;
    case 'emote': showEmote(m); break;
    case 'stats': showStats(m); break;
    case 'konto': kontoStand(m); break;
    case 'claimWait': {
      const d = $('dlg-claim'); d.replaceChildren(el('h2', '', 'Kurz warten'), el('p', '', `${m.partner} muss bestätigen, dass du es bist.`));
      const b = el('button', 'btn', 'Abbrechen'); b.onclick = () => { send({ type: 'cancelClaim' }); d.close(); }; d.append(b);
      if (!d.open) d.showModal(); break;
    }
    case 'error':
      if (m.home) { closeDialogs(); goHome(m.message); if (m.pin) openLogin($('in-name').value.trim(), m.message); } else { toast(m.message, 2600); if (state) renderAll(); }
      break;
    case 'anderesSpiel': location.href = `/${m.spiel}?tisch=${m.code}`; break;
    case 'replaced': wanted = false; ws = null; session = null; store.set('sessionStorage', 'stiche', null); goHome('Du spielst jetzt in einem anderen Fenster weiter.', true); break;
  }
}

/* ---------- Bildschirme ---------- */
function show(id) { document.body.classList.toggle('playing', id === 'tisch'); for (const s of ['home', 'lobby', 'tisch']) $(s).hidden = s !== id; }
function homeMsg(t) { $('home-msg').textContent = t || ''; }
function closeDialogs() { for (const d of document.querySelectorAll('dialog[open]')) d.close(); }
function goHome(msg, keepSaved) {
  if (session && !keepSaved) store.set('localStorage', 'stiche', null);
  session = null; store.set('sessionStorage', 'stiche', null);
  state = null; queue.length = 0; $('btn-resume').hidden = true; $('offline').hidden = true;
  document.title = R.NAME; show('home'); homeMsg(msg);
}

const urlCode = (new URLSearchParams(location.search).get('tisch') || '').toUpperCase().slice(0, 5);
$('in-code').value = urlCode;
if ((saved && saved.name) || wattenName) $('in-name').value = (saved && saved.name) || wattenName;
if (urlCode) $('btn-join').classList.add('primary'), $('btn-create').classList.remove('primary');
$('form-home').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = konto ? konto.name : $('in-name').value.trim(), code = $('in-code').value.trim();
  const how = e.submitter ? e.submitter.value : (code ? 'join' : 'create');
  const join = how === 'join' || (document.activeElement === $('in-code') && code);
  if (join && code.length !== 5) { homeMsg('Der Einladungscode hat fünf Buchstaben.'); return; }
  homeMsg('Verbinde …'); session = null;
  const avatar = store.get('localStorage', 'wizard-figur');
  connect({ type: join ? 'join' : 'create', spiel: 'stiche', name, avatar, ...(join ? { code } : {}) });
});
/* ---------- Konto: Name und PIN ---------- */
function renderKonto() {
  $('gast').hidden = !!konto; $('angemeldet').hidden = !konto; $('in-name').disabled = !!konto;
  $('konto-name').textContent = konto ? konto.name : '';
}
function setKonto(k) { konto = k; store.set('localStorage', 'watten-konto', k); if (k) $('in-name').value = k.name; renderKonto(); }
/** Der Server sagt nach dem Verbinden, ob die Anmeldung noch gilt und wie man gerade heißt. */
function kontoStand(m) {
  if (m.gestoert) { toast('Anmeldung gerade nicht erreichbar, neue Partien zählen nicht.', 3500); return; }
  if (!konto) return;
  if (!m.name) { setKonto(null); toast('Du bist abgemeldet. Melde dich mit deiner PIN neu an.', 3500); } else if (m.name !== konto.name) setKonto({ ...konto, name: m.name });
}
/** Eine Frage an den Server über eine eigene kurze Verbindung, unabhängig vom Tisch. */
function frage(msg) {
  return new Promise((ok, nein) => {
    const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    const ende = (f, x) => { clearTimeout(t); s.onclose = null; s.close(); f(x); };
    const t = setTimeout(() => ende(nein, new Error('Der Server antwortet nicht. Probier es gleich noch einmal.')), 20000);
    let hallo = !!konto;
    s.onopen = () => { if (konto) s.send(JSON.stringify({ type: 'hallo', key: konto.key })); s.send(JSON.stringify(msg)); };
    s.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (hallo) { hallo = false; kontoStand(m); return; }
      if (m.type === 'error') ende(nein, new Error(m.message)); else ende(ok, m);
    };
    s.onclose = () => ende(nein, new Error('Keine Verbindung zum Server. Probier es gleich noch einmal.'));
  });
}
/** Eine noch offene Verbindung gehört zum alten Konto, die nächste meldet sich neu an. */
function neuVerbinden() { if (!session && ws) { wanted = false; const s = ws; ws = null; s.close(); } }
async function kontoFrage(form, msg, fertig) {
  const p = form.querySelector('.kmsg'), knoepfe = [...form.querySelectorAll('button')];
  p.textContent = ''; p.classList.remove('gut'); knoepfe.forEach((b) => { b.disabled = true; });
  try { const m = await frage({ type: 'konto', ...msg }); neuVerbinden(); fertig(m, (t) => { p.textContent = t; p.classList.add('gut'); }); } catch (e) { p.textContent = e.message; }
  knoepfe.forEach((b) => { b.disabled = false; });
}
function openLogin(name, msg) {
  $('lg-name').value = name || ''; $('lg-pin').value = ''; $('form-login').querySelector('.kmsg').textContent = msg || '';
  if (!$('dlg-login').open) $('dlg-login').showModal();
  $(name ? 'lg-pin' : 'lg-name').focus();
}
$('btn-login').onclick = () => openLogin($('in-name').value.trim());
$('form-login').addEventListener('submit', (e) => {
  e.preventDefault();
  const was = e.submitter ? e.submitter.value : 'anmelden';
  kontoFrage(e.target, { was, name: $('lg-name').value, pin: $('lg-pin').value }, (m) => {
    setKonto({ name: m.name, key: m.key }); $('lg-pin').value = ''; $('dlg-login').close(); homeMsg('');
    toast(was === 'neu' ? 'Der Name gehört jetzt dir' : `Servus ${m.name}`, 2200);
  });
});
$('btn-konto').onclick = () => {
  $('kt-name').value = konto.name; $('kt-alt').value = $('kt-neu').value = '';
  $('dlg-konto').querySelectorAll('.kmsg').forEach((p) => { p.textContent = ''; });
  $('dlg-konto').showModal();
};
$('form-name').addEventListener('submit', (e) => {
  e.preventDefault();
  kontoFrage(e.target, { was: 'name', name: $('kt-name').value }, (m, gut) => { setKonto({ ...konto, name: m.name }); $('kt-name').value = m.name; gut(`Du heißt jetzt ${m.name}.`); });
});
$('form-pin').addEventListener('submit', (e) => {
  e.preventDefault();
  kontoFrage(e.target, { was: 'pin', alt: $('kt-alt').value, pin: $('kt-neu').value }, (m, gut) => { $('kt-alt').value = $('kt-neu').value = ''; gut('Die neue PIN gilt.'); });
});
$('btn-abmelden').onclick = () => { frage({ type: 'konto', was: 'abmelden' }).catch(() => {}); setKonto(null); neuVerbinden(); $('dlg-konto').close(); };
$('btn-meine').onclick = async () => { try { const m = await frage({ type: 'stats', spiel: 'stiche' }); $('dlg-konto').close(); showStats(m); } catch (e) { toast(e.message, 3000); } };
document.querySelectorAll('dialog .zu').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
renderKonto();


$('btn-resume').onclick = () => { homeMsg('Verbinde …'); session = saved; connect({ type: 'resume', spiel: 'stiche', code: saved.code, token: saved.token }); };
if (session) connect();
else if (saved && saved.token && (!urlCode || urlCode === saved.code)) { $('btn-resume').hidden = false; $('btn-resume').textContent = `Am Tisch ${saved.code} weiterspielen`; }

$('btn-copy').onclick = async () => {
  const link = `${location.origin}/stiche?tisch=${state.code}`;
  try { await navigator.clipboard.writeText(link); $('btn-copy').textContent = 'Link kopiert'; }
  catch { prompt('Einladungslink zum Kopieren:', link); }
  setTimeout(() => { $('btn-copy').textContent = 'Einladungslink kopieren'; }, 2000);
};
$('btn-start').onclick = () => send({ type: 'start' });
$('btn-bot').onclick = () => send({ type: 'addBot' });
$('btn-lobby-leave').onclick = () => { send({ type: 'leave' }); goHome(); };
$('btn-leave').onclick = () => {
  if (!confirm('Tisch verlassen? Dein Platz bleibt frei, und du kannst später weiterspielen.')) return;
  send({ type: 'leave' }); wanted = false; const s = ws; ws = null; s && s.close();
  store.set('sessionStorage', 'stiche', null); location.href = location.pathname;
};
function openRules() { regelText(state.game ? state.game.rules : state.rules); $('dlg-rules').showModal(); $('dlg-rules').scrollTop = 0; }
$('btn-rules').onclick = () => { $('dlg-menu').close(); openRules(); };
$('btn-lobby-rules').onclick = openRules;
$('btn-regeln').onclick = () => { renderRegeln(); $('dlg-regeln').showModal(); $('dlg-regeln').scrollTop = 0; };
$('dlg-runde').addEventListener('cancel', (e) => e.preventDefault());
$('dlg-claim').addEventListener('cancel', (e) => e.preventDefault());

/* ---------- Regeln: Auswahl und Erklärung ---------- */
const anders = (r) => R.SCHALTER.filter((s) => r[s.id] !== s.werte[0][0]);
const regelKurz = (r) => [{ offen: 'Offene Ansage', verdeckt: 'Verdeckte Ansage', geheim: 'Geheime Ansage' }[r.ansage], r.eins && 'Plus/minus Eins', r.hellsehen && 'Hellsehen in Runde 1', r.laenge === 'kurz' ? '8 Runden' : 'alle Runden'].filter(Boolean).join(', ');
function renderRegeln() {
  const r = state.rules, fokus = document.activeElement && document.activeElement.dataset.k;
  $('schalter').replaceChildren(...R.SCHALTER.map((s) => {
    const w = el('div', 'schalter'), row = el('div', 'werte'); w.append(el('strong', '', s.name), row);
    w.setAttribute('role', 'group'); w.setAttribute('aria-label', s.name);
    for (const [wert, name] of s.werte) {
      const b = el('button', `btn${r[s.id] === wert ? ' an' : ''}`, name);
      b.type = 'button'; b.setAttribute('aria-pressed', String(r[s.id] === wert)); b.dataset.k = s.id + wert;
      if (s.id === 'eins' && wert && r.ansage !== 'offen') { b.disabled = true; b.title = 'Nur bei offener Ansage'; }
      // Zurück zur offenen Ansage: Plus/minus Eins kommt wieder wie voreingestellt
      b.onclick = () => send({ type: 'rules', rules: { ...r, ...(s.id === 'ansage' && r.ansage !== 'offen' ? { eins: true } : {}), [s.id]: wert } }); row.append(b);
    }
    return w;
  }));
  if (fokus) { const b = $('dlg-regeln').querySelector(`[data-k="${fokus}"]`); if (b) b.focus(); }
}
function regelText(r) {
  const T = [
    ['Ziel', 'Sag vor jeder Runde genau an, wie viele Stiche du machst. Nur wer seine Ansage exakt trifft, bekommt Pluspunkte. Nach der letzten Runde gewinnt der höchste Stand, bei Gleichstand teilt ihr euch den Sieg.'],
    ['Karten', 'Es gibt 60 Karten: Rot (Flamme), Blau (Dreizack), Grün (Blatt) und Gelb (Schwingen) je von 1 bis 13, dazu vier Zauberer und vier Narren. Zauberer und Narren gehören zu keiner Farbe, auch wenn ein Zeichen darauf ist.'],
    ['Runden', `In Runde 1 bekommt jeder eine Karte, in Runde 2 zwei und so weiter. ${r.laenge === 'kurz' ? 'Ihr spielt kurz: Nach 8 Runden ist Schluss.' : 'Zu dritt sind es 20 Runden, zu viert 15, zu fünft 12 und zu sechst 10.'} Der Geber wechselt jede Runde.`],
    ['Trumpf', 'Nach dem Austeilen wird eine Karte aufgedeckt, ihre Farbe ist Trumpf. Bei einem Narren gibt es keinen Trumpf. Bei einem Zauberer wählt der Geber die Farbe. Sind alle Karten verteilt, gibt es keinen Trumpf.'],
    ['Ansage', { offen: 'Links vom Geber beginnt es, dann sagt jeder der Reihe nach offen an.', verdeckt: 'Alle sagen gleichzeitig verdeckt an. Aufgedeckt wird, wenn der Letzte fertig ist.', geheim: 'Alle sagen geheim an. Die Ansagen der andern siehst du erst am Ende der Runde.' }[r.ansage]],
    r.eins && ['Plus/minus Eins', 'Alle Ansagen zusammen dürfen nicht genau so viele Stiche ergeben, wie es gibt. Darum ist für den Letzten manchmal eine Zahl gesperrt.'],
    r.hellsehen && ['Hellsehen', 'In Runde 1 siehst du die Karten aller andern, aber nicht deine eigene. Zum Spielen tippst du deine verdeckte Karte an.'],
    ['Bedienen', 'Die angespielte Farbe musst du bedienen. Hast du sie nicht, spielst du, was du willst. Trumpfen musst du nie. Zauberer und Narren darfst du immer spielen.'],
    ['Zauberer', 'Der erste Zauberer im Stich gewinnt. Wird er angespielt, dürfen alle danach frei spielen. Lag vorher schon eine Farbe, muss sie weiter bedient werden.'],
    ['Narr', 'Ein Narr verliert fast immer. Wird er angespielt, legt erst die nächste Zahlenkarte die Farbe fest. Liegen nur Narren, gewinnt der erste.'],
    ['Stich', 'Der erste Zauberer gewinnt, sonst der höchste Trumpf, sonst die höchste Karte der angespielten Farbe. Wer den Stich macht, spielt als Nächster an. Den ersten Stich spielt der Spieler links vom Geber an.'],
    ['Punkte', 'Genau getroffen gibt 20 Punkte und 10 für jeden Stich. Daneben kostet 10 Punkte für jeden Stich zu viel oder zu wenig.'],
  ].filter(Boolean);
  $('regeltext').replaceChildren(el('p', 'regelname', `Eingestellt: ${regelKurz(r)}.`), ...T.map(([t, x]) => { const p = el('p'); p.append(el('b', '', t + ': '), x); return p; }));
}

/* ---------- Figur wählen ---------- */
function openAvatars() { renderAvatars(); $('dlg-avatar').showModal(); }
function renderAvatars() {
  const mine = state.players[state.seat].avatar;
  $('avatars').replaceChildren(...WREGELN.FIGUREN.map((a) => {
    const by = state.players.find((p, i) => p && i !== state.seat && !p.bot && p.avatar === a.id);
    const b = el('button', `awahl${a.id === mine ? ' mein' : ''}`); b.append(WFiguren.bild(a.id), el('span', '', by ? by.name : a.name));
    b.disabled = !!by; b.setAttribute('aria-pressed', String(a.id === mine));
    b.onclick = () => { store.set('localStorage', 'wizard-figur', a.id); send({ type: 'avatar', id: a.id }); $('dlg-avatar').close(); };
    return b;
  }));
}

/* ---------- Tisch vor dem Spiel ---------- */
function renderLobby() {
  WKarten.laden();
  $('lobby-code').textContent = state.code;
  $('plaetze').replaceChildren(...state.players.map((p, i) => {
    const mein = i === state.seat, w = el('div', `platz${p ? '' : ' frei'}${mein ? ' ich' : ''}`), b = el('button', 'sit');
    b.append(p ? WFiguren.bild(p.avatar) : el('span', 'leer'), el('span', '', p ? p.name : 'Frei'));
    if (p) b.append(el('small', '', !p.online ? 'getrennt' : mein ? 'das bist du' : p.host ? 'Gastgeber' : ''));
    if (mein) { b.append(el('span', 'wahl', 'Figur wählen')); b.onclick = openAvatars; } else b.onclick = () => send({ type: 'seat', seat: i });
    w.append(b);
    if (p && p.bot && state.host) { const r = el('button', 'rm', 'entfernen'); r.setAttribute('aria-label', `${p.name} entfernen`); r.onclick = () => send({ type: 'removeBot', seat: i }); w.append(r); }
    return w;
  }));
  if ($('dlg-avatar').open) renderAvatars();
  $('rg-label').textContent = anders(state.rules).length ? 'Eigene Regeln' : 'Standardregeln';
  $('rg-note').textContent = regelKurz(state.rules);
  $('btn-regeln').hidden = !state.host;
  if ($('dlg-regeln').open) { if (state.host) renderRegeln(); else $('dlg-regeln').close(); }
  const n = state.players.filter(Boolean).length;
  $('btn-bot').hidden = !state.host || n === R.MAX;
  $('btn-start').hidden = !state.host; $('btn-start').disabled = n < R.MIN; $('btn-start').textContent = n < R.MIN ? 'Spiel starten' : `Zu ${ZAHL[n]} starten`;
  $('btn-start').textContent += n < R.MIN ? '' : `, ${R.runden(n, state.rules)} Runden`;
  $('lobby-msg').textContent = n < R.MIN ? 'Ihr braucht mindestens drei. Lad Freunde ein oder setz Bots dazu.' : state.host ? '' : 'Der Gastgeber startet das Spiel.';
}
const ZAHL = { 3: 'dritt', 4: 'viert', 5: 'fünft', 6: 'sechst' };

/* ---------- Warteschlange: erst animieren, dann anzeigen ---------- */
const queue = [];
let pumping = false;
async function pump() {
  if (pumping) return;
  pumping = true;
  while (queue.length) {
    const m = queue.shift(), neu = m.events.some((e) => e.t === 'austeilen');
    if ((state && state.game) || neu) {
      for (const e of m.events) {
        if (document.hidden || queue.length > 4 || (e.t === 'austeilen' && !state)) break;
        try { await animate(e, m); } catch (err) { console.error(err); }
      }
    }
    $('fx').replaceChildren();
    if (!session) { queue.length = 0; break; }
    if (!state || !state.game || !m.game || m.game.turn !== state.game.turn || neu) { gehoben = null; sicher = null; }
    state = m;
    renderAll(m.events);
  }
  pumping = false;
}

/* ---------- Anzeige ---------- */
const nm = (seat, s = state) => (s.players[seat] ? s.players[seat].name : '?');
const liste = (n) => n.join(', ').replace(/, ([^,]+)$/, ' und $1');
// Plätze der andern im Uhrzeigersinn ab links von mir (0 bis 1) und wo ihre Karte im Stich liegt (Spalte, Reihe)
const BOGEN = {
  2: [[[0.06, 0], [-0.75, 0]], [[0.94, 0], [0.75, 0]]],
  3: [[[0, 0.7], [-1, 1]], [[0.5, 0], [0, 0]], [[1, 0.7], [1, 1]]],
  4: [[[0, 0.85], [-1, 1]], [[0, 0], [-0.75, 0]], [[1, 0], [0.75, 0]], [[1, 0.85], [1, 1]]],
  5: [[[0, 0.85], [-1, 1]], [[0, 0], [-1, 0]], [[0.5, 0], [0, 0]], [[1, 0], [1, 0]], [[1, 0.85], [1, 1]]],
};
const platzVon = (seat, s = state) => { const n = s.players.length, k = (seat - s.seat + n) % n; return k ? BOGEN[n - 1][k - 1] : [null, [0, 1]]; };
const farbe = (f) => `${WKarten.symbol(f, 'f-' + f)}<span>${R.FARBNAME[f]}</span>`;

let gehoben = null;         // Karte, die beim Vertippschutz auf den zweiten Tipp wartet
let sicher = null;          // Knopf, der auf den zweiten Tipp wartet
let safeTap = !!store.get('localStorage', 'watten-vertippschutz');

function renderAll(events = []) {
  if (!state) return;
  if (Abend.zeig(state)) return; // Spieleabend: gleich geht es los
  renderClaims();
  if (!state.game) { document.title = R.NAME; for (const d of ['dlg-runde', 'dlg-verlauf']) if ($(d).open) $(d).close(); show('lobby'); renderLobby(); return; }
  show('tisch'); WKarten.laden();
  renderInfo(); renderSitze(); renderKnoepfe(); renderHand(events); renderMitte(events); masse(); renderZettel(); renderLetzter(); renderRunde();
  document.title = ichDran() ? `Du bist dran! ${R.NAME}` : R.NAME;
}
/** Wartet das Spiel gerade auf mich? */
function ichDran(g = state.game, me = state.seat) { return g.phase === 'ansage' && g.rules.ansage !== 'offen' ? !g.angesagt[me] : g.turn === me; }

function renderInfo() {
  const g = state.game, f = R.angespielt(g.stich.map((x) => x.karte)), geheim = g.rules.ansage === 'geheim', bekannt = g.ansagen.filter((a) => a != null);
  const summe = bekannt.reduce((a, b) => a + b, 0), d = summe - g.runde;
  const feld = (id, h) => { const x = $(id); if (x.dataset.h !== h) { x.innerHTML = h; x.dataset.h = h; } };
  feld('i-runde', `<b>${g.runde}</b><span>von ${g.runden}</span>`);
  feld('i-trumpf', g.trumpf ? farbe(g.trumpf) : `<span>${g.phase === 'trumpfwahl' ? 'offen' : g.phase === 'austeilen' ? '' : 'keiner'}</span>`);
  feld('i-farbe', f ? farbe(f) : `<span>${g.stich.length ? 'frei' : '–'}</span>`);
  feld('i-summe', `<span>${geheim && !['rundenende', 'gameOver'].includes(g.phase) ? 'geheim' : g.angesagt.every(Boolean) && bekannt.length === g.n ? (d ? `${Math.abs(d)} zu ${d > 0 ? 'viel' : 'wenig'}` : 'genau auf') : bekannt.length && g.rules.ansage === 'offen' ? `${summe} von ${g.runde}` : '–'}</span>`);
}

/* Jeder Platz wird einmal aufgebaut und danach nur aktualisiert, damit die Figuren nicht zucken. */
let sitze = [], sitzKey = '';
function baueSitze() {
  const key = `${state.code}/${state.seat}/${state.players.map((p) => p.avatar).join()}`;
  if (key === sitzKey) return;
  sitzKey = key; $('leute').replaceChildren();
  sitze = state.players.map((p, i) => {
    const ich = i === state.seat, box = ich ? $('selbst') : el('div', 'sitz'), d = { box, fig: WFiguren.make(p.avatar), zahl: el('div', 'zahl'), schild: el('div', 'schild'), notiz: el('div', 'notiz'), bubble: el('div', 'bubble'), geber: el('span', 'geber', 'Geber'), stirn: el('div', 'stirn') };
    d.bubble.hidden = d.stirn.hidden = true;
    const text = el('div', 'stext'); text.append(d.schild, d.zahl, d.notiz);
    box.replaceChildren(d.fig, text, d.geber, d.stirn, d.bubble);
    if (!ich) { const [[x, y]] = platzVon(i); box.style.setProperty('--x', x); box.style.setProperty('--y', y); $('leute').append(box); }
    return d;
  });
  $('feld').dataset.n = state.players.length;
}
function renderSitze() {
  const g = state.game; baueSitze();
  state.players.forEach((p, i) => {
    const d = sitze[i], a = g.ansagen[i], s = g.stiche[i], dran = ichDran(g, i) && ['trumpfwahl', 'ansage', 'spiel'].includes(g.phase);
    d.box.className = `${i === state.seat ? 'selbst' : 'sitz'}${dran ? ' dran' : ''}${p.online ? '' : ' weg'}`;
    d.schild.textContent = p.name;
    d.zahl.textContent = `${s} / ${a ?? (g.angesagt[i] ? '?' : '–')}`;
    d.zahl.className = `zahl${a == null ? '' : s === a ? ' passt' : s > a ? ' drueber' : ''}`;
    d.zahl.setAttribute('aria-label', `${s} Stiche, Ansage ${a ?? (g.angesagt[i] ? 'geheim' : 'fehlt noch')}`);
    d.geber.hidden = g.geber !== i;
    d.notiz.textContent = p.standin ? 'Bot vertritt' : !p.online ? 'getrennt' : `${minus(g.stand[i])} Punkte`;
    const c = g.andere && g.andere[i]; d.stirn.hidden = !c; if (c) { d.stirn.innerHTML = WKarten.html(c); d.stirn.setAttribute('aria-label', `${p.name} hat ${R.name(c)}`); }
  });
}

function renderKnoepfe() {
  const g = state.game, me = state.seat, box = $('knoepfe'), mine = ichDran(); let text = '';
  box.replaceChildren(); box.className = 'knoepfe3';
  const btn = (label, cls, fn) => { const b = el('button', 'btn ' + cls); if (label != null) b.textContent = label; b.onclick = fn; box.append(b); return b; };
  /** Mit Vertippschutz gilt erst der zweite Tipp. */
  const zug = (key, cls, a, label) => btn(label, `${cls}${sicher === key ? ' sicher' : ''}`, () => { if (safeTap && sicher !== key) { sicher = key; renderKnoepfe(); } else act(a); });
  if (state.players[me].standin) { text = 'Ein Bot spielt gerade für dich.'; btn('Selber weiterspielen', 'primary', () => send({ type: 'back' })); }
  else if (g.phase === 'trumpfwahl') {
    if (mine) { text = `Ein Zauberer! Welche Farbe wird Trumpf?${g.blind ? ' Deine Karte kennst du nicht.' : ''}`; box.classList.add('farben'); for (const f of R.FARBEN) zug('t' + f, `farbe b-${f}`, { type: 'trumpf', farbe: f }).innerHTML = farbe(f); } else text = `${nm(g.turn)} wählt die Trumpffarbe.`;
  } else if (g.phase === 'ansage') {
    if (mine) {
      text = g.verboten == null ? 'Wie viele Stiche machst du?' : `Wie viele Stiche machst du? ${g.verboten} ist gesperrt, es darf nicht genau aufgehen.`;
      box.classList.add('zahlen3'); if (g.runde > 9) box.classList.add('viele');
      for (let z = 0; z <= g.runde; z++) { const b = zug('a' + z, '', { type: 'ansage', zahl: z }, z); if (z === g.verboten) { b.disabled = true; b.setAttribute('aria-label', `${z}, gesperrt`); } }
    } else { const rest = g.angesagt.map((x, i) => (x ? null : nm(i))).filter(Boolean); text = g.turn != null ? `${nm(g.turn)} sagt an.` : rest.length > 3 ? `Warte noch auf ${rest.length} Ansagen.` : `Warte auf ${liste(rest)}.`; }
  } else if (g.phase === 'spiel') {
    const f = R.angespielt(g.stich.map((x) => x.karte)), muss = f && g.hand.some((c) => c[0] === f);
    text = !mine ? `${nm(g.turn)} ist dran.` : gehoben ? 'Noch einmal tippen zum Spielen.' : g.blind ? 'Du bist dran. Tipp auf deine verdeckte Karte.' : !g.stich.length ? 'Du bist dran und spielst an.' : muss ? `Du bist dran. Bedien ${R.FARBNAME[f]}.` : 'Du bist dran. Du darfst alles spielen.';
  } else if (g.phase === 'stichende') text = `${g.gewinner === me ? 'Dein' : `${nm(g.gewinner)} macht den`} Stich${g.gewinner === me ? '!' : '.'}`;
  if (state.idle.length && !state.idle.includes(me)) { box.replaceChildren(); box.className = 'knoepfe3'; btn(`Bot für ${liste(state.idle.map((i) => nm(i)))}`, 'stups', () => send({ type: 'takeOver' })); }
  $('status').textContent = text; $('status').classList.toggle('mine', mine && ['trumpfwahl', 'ansage', 'spiel'].includes(g.phase));
}

/* ---------- Hand: nach Farben sortiert, bei vielen Karten in Reihen ---------- */
function ordne(hand, trumpf) {
  const rang = (c) => (c[0] === 'Z' ? 0 : c[0] === 'N' ? 9 : c[0] === trumpf ? 1 : 2 + R.FARBEN.indexOf(c[0]));
  return hand.slice().sort((a, b) => rang(a) - rang(b) || R.wert(b) - R.wert(a));
}
function renderHand(events = []) {
  const g = state.game, box = $('hand3'), n = g.hand.length;
  box.classList.toggle('deal', events.some((e) => e.t === 'austeilen'));
  box.replaceChildren();
  if (!n) { box.style.minHeight = ''; return; }
  // Breite je Karte und Reihen: Jede Karte soll mindestens fingerbreit herausschauen
  const W = box.clientWidth, H = innerHeight, quer = H < 520;
  const breit = Math.min(140, H * (quer ? 0.27 : 0.165)), proReihe = (cw) => Math.max(1, Math.floor((W - cw) / (quer ? 35 : 42)) + 1);
  let cw = breit, reihen = Math.ceil(n / proReihe(cw));
  if (reihen > 1) { cw = Math.min(breit, H * (quer ? 0.18 : reihen > 2 ? 0.125 : 0.15)); reihen = Math.ceil(n / proReihe(cw)); }
  const je = Math.ceil(n / reihen); cw = Math.min(cw, W / (1 + 0.36 * (je - 1))); // auch zweistellige Zahlen sollen ganz zu sehen sein
  const schritt = Math.min(cw + 6, je > 1 ? (W - cw) / (je - 1) : cw), hoch = cw * HOCH;
  const liegt = g.stich.map((x) => x.karte), dran = g.phase === 'spiel' && ichDran() && !state.players[state.seat].standin;
  const darf = new Set(g.blind ? ['?'] : R.erlaubt(g.hand, liegt)), karten = g.blind ? g.hand : ordne(g.hand, g.trumpf);
  for (let r = 0; r < reihen; r++) {
    const row = el('div', 'hreihe'); if (r) row.style.marginTop = `${-hoch * 0.46}px`;
    karten.slice(r * je, (r + 1) * je).forEach((c, i) => {
      const b = el('button', 'hk'); b.style.width = `${cw}px`; if (i) b.style.marginLeft = `${schritt - cw}px`;
      b.innerHTML = c === '?' ? WKarten.back : WKarten.html(c); b.dataset.c = c;
      const name = c === '?' ? 'Deine verdeckte Karte' : R.name(c), tr = c[0] === g.trumpf;
      b.setAttribute('aria-label', name + (tr ? ', Trumpf' : ''));
      b.classList.toggle('trumpf', tr); b.classList.toggle('hoch', gehoben === c);
      if (dran && darf.has(c)) { b.classList.add('geht'); b.onclick = () => { if (safeTap && gehoben !== c) { gehoben = c; renderHand(); renderKnoepfe(); } else { gehoben = null; act({ type: 'karte', karte: c }); } }; } else { if (dran) b.classList.add('nein'); b.disabled = true; }
      row.append(b);
    });
    box.append(row);
  }
}
let groesse; addEventListener('resize', () => { clearTimeout(groesse); groesse = setTimeout(() => { if (state && state.game && !pumping) { renderHand(); renderMitte(); masse(); } }, 80); });

/** Passt Plätze, Stich und Trumpfkarte an die Höhe an, die zwischen Leiste oben und Hand übrig ist. */
function masse() {
  const f = $('feld'), n = state.players.length, H = f.clientHeight, W = f.clientWidth, st = getComputedStyle($('tisch')), breit = innerWidth >= 900 && innerHeight >= 560;
  const fw = parseFloat(st.getPropertyValue('--fw')), sitz = parseFloat(st.getPropertyValue('--sitz')), eng = n > 4 && H < 2 * (fw * 1.333 + 62);
  f.classList.toggle('eng', eng);
  const platz = fw * 1.333 + (eng ? 42 : breit ? 70 : 60), oben = n % 2 ? 6 : platz + 8, frei = H - oben - 4; // zu viert und zu sechst sitzt jemand oben in der Mitte
  sitze.forEach((d, i) => { if (i !== state.seat) { const y = platzVon(i)[0][1]; d.box.style.setProperty('--y', y && n > 4 && H < 340 ? 1 : y); } });
  const kw = Math.max(30, Math.min(breit ? 140 : 108, innerHeight * 0.17, (W - 2 * sitz - 14) / 2.5, frei / 2.12));
  $('mitte').style.cssText = `--kw:${kw}px;top:${oben + frei / 2}px`;
  const k = $('trumpfkarte'), tw = Math.min(breit ? 140 : 118, (frei - 36) / 1.31); k.style.cssText = `--tw:${Math.max(0, tw)}px;top:${oben + frei / 2}px`; k.classList.toggle('klein', tw < 40);
  $('mitte').querySelectorAll('.leg').forEach((d, j) => { const v = versatz(state.game.stich[j].seat); d.style.transform = `translate(calc(-50% + ${v.x}px),calc(-50% + ${v.y}px))`; });
}

/* ---------- Mitte: Trumpfkarte beim Ansagen, danach der Stich ---------- */
const kw = () => parseFloat($('mitte').style.getPropertyValue('--kw')) || 60;
function versatz(seat, s = state) { const [, [x, y]] = platzVon(seat, s), w = kw(); return { x: x * w * 0.74, y: (y - 0.5) * w * 0.8 }; }
function renderMitte(events = []) {
  const g = state.game, box = $('mitte'), k = $('trumpfkarte');
  const vorher = ['austeilen', 'trumpfwahl', 'ansage'].includes(g.phase);
  k.hidden = !vorher || g.phase === 'austeilen';
  if (!k.hidden) {
    const d = el('div', 'tkarte'); if (g.trumpfkarte) d.innerHTML = WKarten.html(g.trumpfkarte);
    if (events.some((e) => e.t === 'austeilen')) d.classList.add('dreh');
    const t = el('p', '', !g.trumpfkarte ? 'Kein Trumpf' : g.trumpf ? `Trumpf ist ${R.FARBNAME[g.trumpf]}` : g.phase === 'trumpfwahl' ? 'Zauberer' : 'Narr: kein Trumpf');
    k.replaceChildren(...(g.trumpfkarte ? [d] : []), t);
  }
  const neu = events.filter((e) => e.t === 'karte').map((e) => e.karte);
  box.replaceChildren(...g.stich.map(({ seat, karte }) => {
    const d = el('div', 'leg'), v = versatz(seat); d.innerHTML = WKarten.html(karte); d.dataset.c = karte;
    const [, [sp, re]] = platzVon(seat); d.style.zIndex = Math.round(re * 10 + sp * 2 + 4); // die Zahl links oben bleibt bei jeder Karte frei
    d.style.transform = `translate(calc(-50% + ${v.x}px),calc(-50% + ${v.y}px))`;
    d.setAttribute('role', 'img'); d.setAttribute('aria-label', `${nm(seat)}: ${R.name(karte)}`);
    if (g.gewinner === seat) d.classList.add('sieg');
    if (neu.includes(karte) && !R.istZahl(karte)) d.classList.add(karte[0] === 'Z' ? 'zauber' : 'wackel');
    return d;
  }));
}

/** Der letzte Stich zum Nachschauen, solange die Runde läuft. */
function renderLetzter() {
  const l = state.game.letzter;
  Letzter.zeig(document.querySelector('.tools2'), 'tool', l && l.stich.map((x) => ({ html: WKarten.html(x.karte), name: x.seat === state.seat ? 'Du' : nm(x.seat), sieg: x.seat === l.seat })), l && `${l.seat === state.seat ? 'Du hast' : `${nm(l.seat)} hat`} ihn gemacht.`);
}

/* ---------- Punktetabelle und Verlauf ---------- */
const mitVorzeichen = (p) => (p > 0 ? `+${p}` : String(p).replace('-', '−'));
const minus = (p) => String(p).replace('-', '−');
function zeile(tag, werte, cls) { const tr = el('tr', cls); werte.forEach((w, i) => { const td = el(i ? tag : 'th', i ? '' : 'name'); if (w instanceof Node) td.append(w); else td.textContent = w; tr.append(td); }); return tr; }
function renderRunde() {
  const g = state.game, d = $('dlg-runde');
  if (!['rundenende', 'gameOver'].includes(g.phase)) { if (d.open) d.close(); return; }
  const over = g.phase === 'gameOver', [ans, st] = g.verlauf[g.verlauf.length - 1], oben = d.open ? d.scrollTop : 0, me = state.seat, kopf = el('div');
  if (over) {
    const f = el('div', 'sieger3'); f.append(...g.sieger.map((i) => WFiguren.bild(state.players[i].avatar))); kopf.append(f);
    kopf.append(el('h2', '', g.sieger.length > 1 ? 'Geteilter Sieg!' : g.sieger[0] === me ? 'Du hast gewonnen!' : `${nm(g.sieger[0])} gewinnt`));
    if (g.sieger.length > 1) kopf.append(el('p', '', `${liste(g.sieger.map((i) => (i === me ? 'Du' : nm(i))))} habt gleich viele Punkte.`.replace(/^((?!Du).)*$/, `${liste(g.sieger.map((i) => nm(i)))} haben gleich viele Punkte.`)));
  } else kopf.append(el('h2', '', `Runde ${g.runde} von ${g.runden}`));
  const t = el('table', 'wertung'), h = el('thead'), b = el('tbody');
  h.append(zeile('th', ['Name', 'Ansage', 'Stiche', 'Punkte', 'Gesamt']));
  const folge = state.players.map((_, i) => i).sort((x, y) => g.stand[y] - g.stand[x]);
  for (const i of folge) { const p = R.punkte(ans[i], st[i]); b.append(zeile('td', [i === me ? 'Du' : nm(i), ans[i], st[i], mitVorzeichen(p), el('b', '', minus(g.stand[i]))], `${p > 0 ? 'gut' : 'schlecht'}${i === me ? ' mein' : ''}`)); }
  t.append(h, b);
  const row = el('div', 'btns'), kn = (x, c, fn) => { const q = el('button', 'btn ' + c, x); q.onclick = fn; row.append(q); return q; };
  d.replaceChildren(kopf, t);
  if (over && state.abend) { Abend.ende(state, d, kn, send, lock); kn('Verlauf', '', openVerlauf); }
  else if (over) {
    const yes = state.votes.includes(me), fehlt = state.players.filter((p, i) => !p.bot && !p.standin && !state.votes.includes(i)).map((p) => p.name);
    kn(yes ? `Warte auf ${liste(fehlt)}` : 'Revanche', 'primary', () => { lock(); send({ type: 'rematch' }); }).disabled = yes;
    if (!yes && state.votes.length) d.append(el('p', 'tally', `${liste(state.votes.map((i) => nm(i)))} ${state.votes.length > 1 ? 'wollen' : 'will'} eine Revanche.`));
    kn('Verlauf', '', openVerlauf);
    kn('Zurück zum Tisch', '', () => { lock(); send({ type: 'toLobby' }); });
  } else if (state.players[me].standin) kn('Selber weiterspielen', 'primary', () => send({ type: 'back' }));
  else {
    const done = g.ready.includes(me), rest = state.players.map((_, i) => i).filter((i) => !g.ready.includes(i) && !state.players[i].bot && !state.players[i].standin);
    kn(!done ? 'Nächste Runde' : !rest.length ? 'Gleich geht es weiter' : rest.length > 3 ? `Warte auf ${rest.length} Spieler` : `Warte auf ${liste(rest.map((i) => nm(i)))}`, 'primary', () => act({ type: 'ready' })).disabled = done;
  }
  d.append(row);
  if (!d.open) d.showModal();
  d.scrollTop = oben;
}
function openVerlauf() {
  const g = state.game, n = state.players.length, t = el('table', `vtab n${n}`), h = el('thead'), b = el('tbody'), sum = Array(n).fill(0);
  h.append(zeile('th', ['', ...state.players.map((p) => p.name)]));
  g.verlauf.forEach(([a, s], r) => b.append(zeile('td', [String(r + 1), ...a.map((x, i) => { const p = R.punkte(x, s[i]); sum[i] += p; const c = el('div', p > 0 ? 'gut' : 'schlecht'); c.append(el('b', '', minus(sum[i])), el('small', '', `${s[i]} / ${x}`)); return c; })])));
  t.append(h, b);
  $('verlauf').replaceChildren(...(g.verlauf.length ? [t, el('p', 'small', 'Oben der Gesamtstand nach der Runde, darunter Stiche / Ansage.')] : [el('p', '', 'Nach der ersten Runde steht hier der Verlauf.')]));
  if ($('dlg-menu').open) $('dlg-menu').close();
  $('dlg-verlauf').showModal(); $('dlg-verlauf').scrollTop = $('dlg-verlauf').scrollHeight;
}
$('btn-verlauf').onclick = $('zettel').onclick = openVerlauf;
/** Pergament auf dem Tisch (nur am großen Bildschirm): meine letzten Runden mit Ansage und Stichen. */
function renderZettel() {
  const g = state.game, me = state.seat, t = el('table'), h = el('thead'), b = el('tbody');
  const alle = g.verlauf.map(([a, s], r) => [r + 1, a[me], s[me], R.punkte(a[me], s[me])]);
  if (alle.length < g.runde) alle.push([g.runde, g.ansagen[me] ?? '–', g.stiche[me]]);
  h.append(zeile('th', ['Runde', 'Ansage', 'Stiche']));
  for (const [r, a, s, p] of alle.slice(-5)) b.append(zeile('td', [String(r), String(a), String(s)], p === undefined ? '' : p > 0 ? 'gut' : 'schlecht'));
  t.append(h, b);
  $('zettel').className = `zettel zu${state.players.length}`;
  $('zettel').replaceChildren(el('strong', '', 'Runden'), t, el('span', '', `${minus(g.stand[me])} Punkte`));
}
$('dlg-verlauf').addEventListener('close', () => { if (state && state.game) renderRunde(); });

/* ---------- Emotes und Sprechblasen ---------- */
let emoteMute = !!store.get('localStorage', 'watten-emotes-stumm'), emoteUntil = 0;
function blase(seat, inhalt, ms, bild) {
  const d = state && state.game && sitze[seat]; if (!d) return;
  const b = d.bubble; b.classList.toggle('pic', !!bild); if (bild) { b.innerHTML = inhalt; b.setAttribute('aria-label', bild); } else { b.textContent = inhalt; b.removeAttribute('aria-label'); }
  b.hidden = false; clearTimeout(d.bt); d.bt = setTimeout(() => { b.hidden = true; }, ms);
}
function showEmote(m) { const e = ZEICHEN.EMOTES[m.n]; if (!emoteMute && e) blase(m.seat, e.bild ? EmoteBilder[e.bild] : e.text, ZEICHEN.EMOTE_DAUER, e.bild && e.name); }
function closeEmotes() { $('emotes').hidden = true; $('btn-emote').setAttribute('aria-expanded', 'false'); }
ZEICHEN.EMOTES.forEach((e, n) => {
  const b = el('button', 'emo'); if (e.bild) { b.innerHTML = EmoteBilder[e.bild]; b.setAttribute('aria-label', e.name); } else b.textContent = e.text;
  b.onclick = () => {
    closeEmotes(); if (Date.now() < emoteUntil) return;
    emoteUntil = Date.now() + ZEICHEN.EMOTE_PAUSE + 100;
    send({ type: 'emote', n }); $('btn-emote').disabled = true;
    setTimeout(() => { $('btn-emote').disabled = false; }, emoteUntil - Date.now());
  };
  $('emotes').append(b);
});
$('btn-emote').onclick = () => { const o = $('emotes').hidden; $('emotes').hidden = !o; $('btn-emote').setAttribute('aria-expanded', String(o)); };
document.addEventListener('pointerdown', (e) => { if (!$('emotes').hidden && !e.target.closest('#emotes,#btn-emote')) closeEmotes(); });

/* ---------- Menü, Ton, Statistik ---------- */
function renderMenu() {
  $('vol').value = Klang.mute ? 0 : Math.round(Klang.vol * 100);
  $('btn-mute').textContent = Klang.mute ? 'Ton an' : 'Ton aus';
  $('btn-safe').textContent = safeTap ? 'Vertippschutz ausschalten' : 'Vertippschutz einschalten';
  $('btn-emute').textContent = emoteMute ? 'Emotes wieder anzeigen' : 'Emotes stummschalten';
}
$('btn-menu').onclick = () => { closeEmotes(); renderMenu(); $('dlg-menu').showModal(); };
$('vol').oninput = () => { Klang.vol = $('vol').value / 100; $('btn-mute').textContent = 'Ton aus'; };
$('vol').onchange = () => Klang.play('karte');
$('btn-mute').onclick = () => { Klang.mute = !Klang.mute; renderMenu(); Klang.play('karte'); };
$('btn-safe').onclick = () => { safeTap = !safeTap; sicher = null; store.set('localStorage', 'watten-vertippschutz', safeTap || null); renderMenu(); if (state && state.game) renderAll(); };
$('btn-emute').onclick = () => { emoteMute = !emoteMute; store.set('localStorage', 'watten-emotes-stumm', emoteMute || null); renderMenu(); };
$('btn-stats').onclick = $('btn-lobby-stats').onclick = () => send({ type: 'stats', spiel: 'stiche' });
function showStats(m) {
  const d = $('dlg-stats'), zahl = (x) => (x == null ? '–' : minus(x));
  d.replaceChildren(el('h2', '', 'Statistik'));
  for (const p of m.list) {
    const w = el('section', 'zahlen'), dl = el('dl');
    for (const [t, x] of [['Partien', p.partien], ['Siege', p.siege], ['Ansage getroffen', p.ansagen ? `${Math.round((p.treffer / p.ansagen) * 100)} %` : '–'], ['Höchster Endstand', zahl(p.endstand)], ['Beste Runde', zahl(p.runde)]]) { const c = el('div'); c.append(el('dt', '', t), el('dd', '', x)); dl.append(c); }
    w.append(el('h3', '', p.name), dl); d.append(w);
  }
  if (m.gaeste.length) d.append(el('p', 'small', `Ohne Statistik, weil als Gast dabei: ${m.gaeste.join(', ')}.`));
  if (!m.konto) d.append(el('p', 'small', 'Leg auf der Startseite Name und PIN fest, dann zählt auch deine.'));
  d.append(el('p', 'small', m.durable ? `Zählt nur ${R.NAME}. Wird dauerhaft gespeichert.` : 'Auf diesem kostenlosen Server geht die Statistik bei jedem Neustart verloren.'));
  const f = el('form'); f.method = 'dialog'; f.append(el('button', 'btn primary', 'Schließen')); d.append(f);
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}

/* ---------- Hinweise und große Momente ---------- */
let noticeTimer;
function notice(m) {
  const n = $('notice');
  n.textContent = { away: `${m.name} ist weg.`, bot: `Für ${m.name} spielt jetzt ein Bot.`, back: `${m.name} ist wieder da.` }[m.kind] || '';
  n.classList.add('on'); clearTimeout(noticeTimer); noticeTimer = setTimeout(() => n.classList.remove('on'), 3200);
}
let momentTimer;
/** Liegt über allem und nimmt keine Eingaben an. */
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function moment(html, ms = 1450, ton = 'gross') {
  const m = $('moment'); m.innerHTML = html; clearTimeout(momentTimer);
  try { if (m.matches(':popover-open')) m.hidePopover(); m.showPopover(); } catch { m.classList.add('open'); }
  Klang.play(ton);
  momentTimer = setTimeout(() => { try { m.hidePopover(); } catch { m.classList.remove('open'); } m.replaceChildren(); }, ms);
}

function renderClaims() {
  const d = $('dlg-claim'), c = state.claims && state.claims[0];
  if (!c) { if (d.open) d.close(); return; }
  d.dataset.mode = 'ask';
  d.replaceChildren(el('h2', '', 'Wieder da?'), el('p', '', `Jemand möchte von einem neuen Gerät als ${c.name} weiterspielen und sieht dann dessen Karten. Ist das wirklich ${c.name}?`));
  const row = el('div', 'btns');
  for (const [t, cl, ok] of [['Ja, reinlassen', 'primary', true], ['Nein', '', false]]) { const b = el('button', 'btn ' + cl, t); b.onclick = () => send({ type: 'claim', id: c.id, ok }); row.append(b); }
  d.append(row); if (!d.open) d.showModal();
}

let toastTimer;
function toast(t, ms = 1500) { const x = $('toast'); x.textContent = t; x.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => x.classList.remove('on'), ms); }

/* ---------- Animationen ---------- */
const rect = (n) => n.getBoundingClientRect();
const mid = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
function flyer(html, w) { const d = el('div'); d.innerHTML = html; d.style.width = w + 'px'; $('fx').append(d); return d; }
function move(node, from, to, w, ms, o = {}) {
  const h = w * HOCH, at = (p, r = 0, s = 1) => `translate(${p.x - w / 2}px,${p.y - h / 2}px) rotate(${r}deg) scale(${s})`;
  const a = node.animate([{ transform: at(from, o.r0, o.s0), opacity: 1 }, { transform: at(to, o.r1, o.s1), opacity: o.fade ? 0 : 1 }],
    { duration: calm.matches ? 1 : ms, delay: calm.matches ? 0 : o.delay || 0, easing: 'cubic-bezier(.25,.75,.3,1)', fill: 'both' });
  return Promise.race([a.finished, wait(ms + (o.delay || 0) + 250)]);
}
/** Kleine Sterne, die von einer Stelle wegfliegen. Räumen sich selbst auf. */
function funken(p, n = 12, farben = ['#ffd76a', '#fff', '#c9a2ff']) {
  if (calm.matches) return;
  for (let i = 0; i < n; i++) {
    const s = el('i', 'funke'), a = (i / n) * Math.PI * 2 + Math.random() * 0.5, r = 50 + Math.random() * 60;
    s.innerHTML = WKarten.symbol('S'); s.style.color = farben[i % farben.length]; $('glanz').append(s);
    s.animate([{ transform: `translate(${p.x}px,${p.y}px) scale(.3)`, opacity: 1 }, { transform: `translate(${p.x + Math.cos(a) * r}px,${p.y + Math.sin(a) * r}px) scale(1) rotate(160deg)`, opacity: 0 }], { duration: 650 + Math.random() * 300, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'both' }).finished.then(() => s.remove(), () => s.remove());
  }
}
const figur = (seat) => mid(rect(sitze[seat].fig));

async function animate(e, next) {
  switch (e.t) {
    case 'austeilen': {
      gehoben = null; for (const d of ['dlg-runde', 'dlg-verlauf']) if ($(d).open) $(d).close();
      const g = next.game, leer = { phase: 'austeilen', turn: null, hand: [], trumpf: null, trumpfkarte: null, andere: null, stich: [], ansagen: g.ansagen.map(() => null), angesagt: g.ansagen.map(() => false), stiche: g.stiche.map(() => 0), gewinner: null };
      state = { ...next, idle: [], game: { ...g, ...leer } };
      show('tisch'); renderAll(); $('status').textContent = `Runde ${e.runde}: ${nm(e.geber)} gibt.`;
      Klang.play('mischen');
      if (!calm.matches) {
        const w = 54, c = mid(rect($('mitte'))), n = next.players.length, k = Math.min(3, e.runde);
        await wait(200);
        for (let i = 0; i < n; i++) setTimeout(() => Klang.play('geben'), i * 90);
        await Promise.all(Array.from({ length: n }, (_, i) => (e.geber + 1 + i) % n).flatMap((s, i) => { const z = s === next.seat ? mid(rect($('hand3'))) : figur(s); return Array.from({ length: k }, (_, j) => move(flyer(WKarten.back, w), c, { x: z.x + (j - (k - 1) / 2) * 16, y: z.y }, w, 360, { delay: i * 90 + j * 60, s1: s === next.seat ? 1 : 0.5, fade: s !== next.seat })); }));
        await wait(100);
      }
      break;
    }
    case 'trumpfwahl': toast(`${e.seat === next.seat ? 'Du wählst' : `${nm(e.seat, next)} wählt`} ${R.FARBNAME[e.farbe]} als Trumpf`, 1600); Klang.play('zauber'); funken(mid(rect($('trumpfkarte')))); await wait(500); break;
    case 'ansage': if (e.seat !== next.seat && e.zahl != null) blase(e.seat, `Ich mach ${e.zahl}`, 1500); Klang.play('halten'); break;
    case 'aufgedeckt': e.ansagen.forEach((a, i) => { if (i !== next.seat) blase(i, `Ich mach ${a}`, 2200); }); Klang.play('klopfen'); await wait(600); break;
    case 'karte': {
      const w = kw(), m = mid(rect($('mitte'))), v = versatz(e.seat, next), ziel = { x: m.x + v.x, y: m.y + v.y };
      const b = e.seat === next.seat && ($('hand3').querySelector(`[data-c="${e.karte}"]`) || $('hand3').querySelector('[data-c="?"]')), von = b ? mid(rect(b)) : figur(e.seat);
      $('trumpfkarte').hidden = true;
      if (b) b.style.visibility = 'hidden';
      await move(flyer(WKarten.html(e.karte), w), von, ziel, w, 300, { s0: b ? rect(b).width / w : 0.5, r0: b ? 0 : -8 });
      Klang.play(e.karte[0] === 'Z' ? 'zauberer' : e.karte[0] === 'N' ? 'narr' : 'karte');
      if (e.karte[0] === 'Z') funken(ziel);
      break;
    }
    case 'abraeumen': {
      if (calm.matches) break;
      const w = kw(), z = figur(e.seat), k = [...$('mitte').children], orte = k.map((x) => mid(rect(x)));
      Klang.play('stich');
      k.forEach((x) => { x.style.visibility = 'hidden'; });
      await Promise.all(k.map((x, i) => move(flyer(x.innerHTML, w), orte[i], z, w, 300, { s1: 0.3, fade: true })));
      $('mitte').replaceChildren();
      break;
    }
    case 'wertung': {
      state = { ...state, game: { ...state.game, stich: [], hand: [], stiche: e.stiche, ansagen: e.ansagen, angesagt: e.ansagen.map(() => true) } };
      renderInfo(); renderSitze(); renderHand();
      e.punkte.forEach((p, i) => {
        const f = el('b', `plus ${p > 0 ? 'gut' : 'schlecht'}`, mitVorzeichen(p)), o = figur(i); f.style.left = `${o.x}px`; f.style.top = `${o.y}px`; $('glanz').append(f); setTimeout(() => f.remove(), 1700);
        if (p > 0) funken(o, 10, ['#ffd76a', '#8fe08f', '#fff']);
      });
      $('status').textContent = e.punkte[next.seat] > 0 ? 'Ansage getroffen!' : 'Leider daneben.';
      if (e.punkte[next.seat] > 0) Klang.play('treffer');
      await wait(1450); break;
    }
  }
}
