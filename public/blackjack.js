'use strict';
/*
 * Oberfläche für Blackjack. Karten, Chips und Regeln verwaltet der Server; hier wird nur angezeigt.
 * Verbindung, Konto, Figuren, Emotes und Hinweise arbeiten wie bei den andern Spielen.
 */
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const R = BJREGELN;
const HOCH = 640 / 340;     // Höhe zu Breite einer Karte

const faecher = () => $('fan').replaceChildren(...['PA', 'HK', 'KD', 'RB'].map((c, i) => { const d = el('div'); d.innerHTML = BJKarten.html(c); d.style.transform = `rotate(${(i - 1.5) * 14}deg)`; return d; }));
faecher(); BJKarten.bereit.then(() => { faecher(); if (state) renderAll(); });

/* ---------- Speicher ---------- */
const store = {
  get(area, k) { try { return JSON.parse(window[area].getItem(k)); } catch { return null; } },
  set(area, k, v) { try { v == null ? window[area].removeItem(k) : window[area].setItem(k, JSON.stringify(v)); } catch { /* privat */ } },
};
let session = store.get('sessionStorage', 'blackjack');     // dieser Tab
const saved = store.get('localStorage', 'blackjack');       // dieses Gerät
const wattenName = (store.get('localStorage', 'watten') || {}).name;
let konto = store.get('localStorage', 'watten-konto');       // { name, key }, gilt für alle Spiele
function remember(s) { session = s; store.set('sessionStorage', 'blackjack', s); store.set('localStorage', 'blackjack', s); }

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
    if (session && !outbox.some((m) => ['create', 'join', 'resume'].includes(m.type))) outbox.unshift({ type: 'resume', spiel: 'blackjack', code: session.code, token: session.token });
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
const act = (action) => { sicher = null; if (action.type !== 'aufhoeren' && action.type !== 'pause' && action.type !== 'bleiben') lock(); send({ type: 'act', action }); };
function lock() { document.querySelectorAll('#knoepfe button').forEach((b) => { b.disabled = true; }); }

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
  switch (m.type) {
    case 'joined': closeDialogs(); remember({ code: m.code, token: m.token, name: (konto && konto.name) || $('in-name').value.trim() || (session || saved || {}).name }); queue.length = 0; state = null; break;
    case 'state': queue.push(m); pump(); break;
    case 'notice': notice(m); break;
    case 'emote': showEmote(m); break;
    case 'stats': showStats(m); break;
    case 'konto': kontoStand(m); break;
    case 'uebersicht': wanted = false; uebersicht(m); break;
    case 'error':
      if (m.home) { closeDialogs(); goHome(m.message); if (m.pin) openLogin($('in-name').value.trim(), m.message); } else { toast(m.message, 2600); if (state) renderAll(); }
      break;
    case 'anderesSpiel': location.href = `/${m.spiel}?tisch=${m.code}`; break;
    case 'replaced': wanted = false; ws = null; session = null; store.set('sessionStorage', 'blackjack', null); goHome('Du spielst jetzt in einem anderen Fenster weiter.', true); break;
  }
}

/* ---------- Bildschirme ---------- */
function show(id) { document.body.classList.toggle('playing', id === 'tisch'); for (const s of ['home', 'tisch']) $(s).hidden = s !== id; }
function homeMsg(t) { $('home-msg').textContent = t || ''; }
function closeDialogs() { for (const d of document.querySelectorAll('dialog[open]')) d.close(); }
function goHome(msg, keepSaved) {
  if (session && !keepSaved) store.set('localStorage', 'blackjack', null);
  session = null; store.set('sessionStorage', 'blackjack', null);
  state = null; queue.length = 0; kaesten.forEach((k) => k.box.remove()); kaesten.clear(); $('btn-resume').hidden = true; $('offline').hidden = true;
  document.title = 'Blackjack'; show('home'); homeMsg(msg);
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
  const avatar = store.get('localStorage', 'watten-figur');
  connect({ type: join ? 'join' : 'create', spiel: 'blackjack', name, avatar, ...(join ? { code } : {}) });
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
$('btn-meine').onclick = async () => { try { const m = await frage({ type: 'stats', spiel: 'blackjack' }); $('dlg-konto').close(); showStats(m); } catch (e) { toast(e.message, 3000); } };
document.querySelectorAll('dialog .zu').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
renderKonto();


$('btn-resume').onclick = () => { homeMsg('Verbinde …'); session = saved; connect({ type: 'resume', spiel: 'blackjack', code: saved.code, token: saved.token }); };
if (session) setTimeout(() => connect()); // erst wenn das ganze Skript da ist
else if (saved && saved.token && (!urlCode || urlCode === saved.code)) { $('btn-resume').hidden = false; $('btn-resume').textContent = `Am Tisch ${saved.code} weiterspielen`; }

for (const b of [$('btn-copy'), $('btn-copy2')]) b.onclick = async () => {
  const link = `${location.origin}/blackjack?tisch=${state.code}`, t = b.textContent;
  try { await navigator.clipboard.writeText(link); b.textContent = 'Link kopiert'; } catch { prompt('Einladungslink zum Kopieren:', link); }
  setTimeout(() => { b.textContent = t; }, 2000);
};
$('btn-auf').onclick = () => { const geht = gilt('geht', ichBin()); act({ type: geht ? 'bleiben' : 'aufhoeren' }); if (ichBin()) wuensche('geht', !geht); };
$('btn-pause').onclick = () => { const p = ichBin(); if (!p) return; const an = !gilt('pause', p); act({ type: 'pause', an }); wuensche('pause', an); };
$('btn-bot').onclick = $('btn-ein-bot').onclick = () => send({ type: 'addBot' });
$('btn-rules').onclick = () => { $('dlg-menu').close(); regelText(state.game.rulesNeu || state.game.rules); $('dlg-rules').showModal(); $('dlg-rules').scrollTop = 0; };
$('btn-regeln').onclick = () => { $('dlg-menu').close(); renderRegeln(); $('dlg-regeln').showModal(); $('dlg-regeln').scrollTop = 0; };
$('btn-figur').onclick = () => { $('dlg-menu').close(); openAvatars(); };
$('btn-schauen').onclick = () => { $('dlg-menu').close(); act({ type: 'zuschauen' }); };
$('btn-rang').onclick = () => { renderRang(); $('dlg-rang').showModal(); };
$('btn-tipp').onclick = () => { tippAn = !tippAn; store.set('localStorage', 'blackjack-tipp', tippAn || null); hinweis(tippAn ? 'Tipp-Hilfe an: Du siehst den rechnerisch besten Zug.' : 'Tipp-Hilfe aus.'); renderAll(); };

/* ---------- Regeln: Auswahl und Erklärung ---------- */
const anders = (r) => R.SCHALTER.filter((s) => r[s.id] !== s.werte[0][0]);
const regelKurz = (r) => anders(r).map((s) => ({ gleichzeitig: 'alle gleichzeitig', blackjack: 'Blackjack zahlt 1:1', weich17: 'Bank zieht bei weicher 17', versicherung: 'ohne Versicherung', aufgeben: 'mit Aufgeben' }[s.id])).join(', ') || 'Standardregeln';
/** Nur für den Gastgeber: Regeln ab der nächsten Runde und Bots. */
function renderRegeln() {
  const g = state.game, r = g.rulesNeu || g.rules, fokus = document.activeElement && document.activeElement.dataset.k;
  $('schalter').replaceChildren(...R.SCHALTER.map((s) => {
    const w = el('div', 'schalter'), row = el('div', 'werte'); w.append(el('strong', '', s.name), row);
    w.setAttribute('role', 'group'); w.setAttribute('aria-label', s.name);
    for (const [wert, name] of s.werte) {
      const b = el('button', `btn${r[s.id] === wert ? ' an' : ''}`, name);
      b.type = 'button'; b.setAttribute('aria-pressed', String(r[s.id] === wert)); b.dataset.k = s.id + wert;
      b.onclick = () => send({ type: 'rules', rules: { ...r, [s.id]: wert } }); row.append(b);
    }
    return w;
  }));
  $('regel-ab').textContent = g.rulesNeu ? 'Deine Änderung gilt ab der nächsten Runde.' : 'Änderungen gelten ab der nächsten Runde.';
  const bots = g.plaetze.filter((p) => p && p.bot);
  $('bots').replaceChildren(...bots.map((p) => { const z = el('div', 'botzeile'), b = el('button', 'btn', p.geht ? 'geht gleich' : 'Wegnehmen'); b.type = 'button'; b.disabled = p.geht; b.onclick = () => send({ type: 'removeBot', seat: p.id }); z.append(el('span', '', p.name), b); return z; }));
  $('btn-bot').disabled = !g.plaetze.includes(null);
  if (fokus) { const b = $('dlg-regeln').querySelector(`[data-k="${fokus}"]`); if (b) b.focus(); }
}
function regelText(r) {
  const T = [
    ['Ziel', 'Komm näher an 21 als die Bank, aber nicht darüber. Jeder spielt für sich gegen die Bank, die spielt der Computer.'],
    ['Werte', '2 bis 10 zählen nach Zahl, Bube (J), Dame (Q) und König (K) 10. Ein Ass zählt 11, solange du damit nicht über 21 kommst, sonst 1. „7 / 17“ heißt: weiche Hand, mit der nächsten Karte kannst du dich nicht überkaufen.'],
    ['Setzen', 'Setz mindestens 10 Chips. Nach oben gibt es keine Grenze, du kannst auch alles setzen. Dann reicht es aber nicht mehr zum Verdoppeln, Teilen oder Versichern. Sobald der Erste fertig ist, haben die anderen 15 Sekunden. Wer nicht setzt, ist diese Runde nicht dabei.'],
    ['Karten', 'Du bekommst zwei offene Karten, die Bank eine. Ihre zweite Karte zieht sie erst, wenn alle fertig sind.'],
    ['Ablauf', `${r.gleichzeitig ? 'Alle spielen gleichzeitig.' : 'Ihr seid reihum dran.'} Nach 20 Sekunden ohne Zug wird automatisch gehalten.`],
    ['Ziehen und Halten', 'Zieh so oft du willst. Bei 21 geht es von selbst weiter. Über 21 ist die Hand sofort verloren, auch wenn die Bank später überkauft.'],
    ['Verdoppeln', 'Mit deinen ersten zwei Karten, auch nach dem Teilen. Du verdoppelst den Einsatz und bekommst genau eine Karte.'],
    ['Teilen', 'Zwei Karten mit gleichem Wert kannst du auf zwei Hände teilen, mit einem zweiten Einsatz in gleicher Höhe. Höchstens vier Hände. Asse nur einmal, und jedes bekommt genau eine Karte. 21 nach dem Teilen ist kein Blackjack.'],
    r.aufgeben && ['Aufgeben', 'Nur als allererster Zug. Du bekommst den halben Einsatz zurück. Hat die Bank Blackjack, ist der ganze Einsatz weg.'],
    ['Bank', r.weich17 === 'zieht' ? 'Die Bank zieht bis 16 und auch bei einer weichen 17. Ab einer harten 17 hält sie.' : 'Die Bank zieht bis 16 und hält ab 17, auch bei einer weichen 17.'],
    ['Blackjack', `Ass und ein Zehnerwert mit den ersten zwei Karten. Das schlägt jede andere 21 und zahlt ${r.blackjack}${r.blackjack === '3:2' ? ', also 75 Chips bei Einsatz 50' : ''}. Hat die Bank auch Blackjack, bekommst du den Einsatz zurück.`],
    ['Ergebnis', 'Gewonnen: Einsatz noch einmal dazu. Gleichstand: Einsatz zurück. Verloren: Einsatz weg.'],
    ['Bank hat Blackjack', 'Dann verlierst du nur deinen ersten Einsatz. Was du beim Verdoppeln oder Teilen dazugelegt hast, kommt zurück. Hände über 21 bleiben verloren.'],
    r.versicherung && ['Versicherung', 'Zeigt die Bank ein Ass, kannst du für den halben Einsatz auf Bank-Blackjack wetten. Trifft das zu, zahlt sie 2:1, sonst ist sie weg.'],
    ['Pause und Aufhören', 'In Pause bleibst du sitzen, setzt aber nicht. Nach 5 Runden ohne Einsatz stehst du auf. Aufhören kannst du jederzeit, deine laufende Hand spielst du noch fertig. Kommst du an diesen Tisch zurück, hast du deinen alten Stand.'],
    ['Chips', 'Jeder startet mit 1000. Unter 10 Chips kannst du dir kostenlos neue holen. Am Tisch zählt der Gewinn, deshalb bringt das keinen Vorteil. Die Chips haben keinen Wert.'],
  ].filter(Boolean);
  $('regeltext').replaceChildren(el('p', 'regelname', `Eingestellt: ${regelKurz(r)}.`), ...T.map(([t, x]) => { const p = el('p'); p.append(el('b', '', t + ': '), x); return p; }));
}

/* ---------- Figur wählen ---------- */
function openAvatars() { renderAvatars(); $('dlg-avatar').showModal(); }
function renderAvatars() {
  const mine = state.leute[state.ich].avatar, namen = Object.fromEntries([...state.game.plaetze.filter(Boolean), ...state.game.zuschauer].map((p) => [p.id, p]));
  $('avatars').replaceChildren(...ZEICHEN.AVATARE.map((a) => {
    const by = Object.keys(state.leute).find((id) => id !== state.ich && namen[id] && !namen[id].bot && state.leute[id].avatar === a.id);
    const b = el('button', `awahl${a.id === mine ? ' mein' : ''}`); b.append(Figuren.bild(a.id), el('span', '', by ? namen[by].name : a.name));
    b.disabled = !!by; b.setAttribute('aria-pressed', String(a.id === mine));
    b.onclick = () => { store.set('localStorage', 'watten-figur', a.id); send({ type: 'avatar', id: a.id }); $('dlg-avatar').close(); };
    return b;
  }));
}

/* ---------- Warteschlange: erst animieren, dann anzeigen ---------- */
const queue = [];
let pumping = false;
async function pump() {
  if (pumping) return;
  pumping = true;
  while (queue.length) {
    const m = queue.shift();
    if (state && state.ich === m.ich) for (const e of m.events) {
      if (document.hidden || queue.length > 5) break;
      try { await animate(e, m); } catch (err) { console.error(err); }
    }
    if (!session) { queue.length = 0; break; }
    const alt = state; state = m; m.da = Date.now();
    if (!alt || alt.game.phase !== m.game.phase || alt.game.runde !== m.game.runde) { sicher = null; if (m.game.phase === 'setzen') stapel = []; }
    if (Date.now() - gesendet > 700 || !ichBin() || ichBin().fertig) geplant = ichBin() ? ichBin().einsatz : 0;
    neueKarte = null;
    renderAll();
  }
  pumping = false;
}

/* ---------- Anzeige ---------- */
const zahl = (n) => Number(n).toLocaleString('de-DE');
/** Große Zahlen kurz, wo wenig Platz ist: 12,5k, 3,4 Mio */
const kurz = (n) => { const a = Math.abs(n); for (const [w, t] of [[1e9, ' Mrd'], [1e6, ' Mio'], [1e3, 'k']]) if (a >= Math.max(w, 1e4)) return (Math.floor(a / w * 10) / 10).toLocaleString('de-DE', { maximumFractionDigits: a >= w * 100 ? 0 : 1 }) + t; return zahl(a); };
const mitVz = (f) => (n) => (n > 0 ? `+${f(n)}` : n < 0 ? `−${f(-n)}` : '0');
const plus = mitVz(zahl), plusKurz = mitVz(kurz);
const vz = (n) => (n > 0 ? 'bjgut' : n < 0 ? 'bjschlecht' : '');
const ichBin = (s = state) => s.game.plaetze.find((p) => p && p.id === s.ich) || null;
const zuschauer = (s = state) => s.game.zuschauer.find((p) => p.id === s.ich) || null;
const wer = (id) => { const g = state.game, p = [...g.plaetze, ...g.zuschauer].find((x) => x && x.id === id); return p ? p.name : 'Jemand'; };
let safeTap = !!store.get('localStorage', 'watten-vertippschutz'), sicher = null;
let tippAn = store.get('localStorage', 'blackjack-tipp') === true; // jeder für sich, am Anfang aus
let geplant = 0, gesendet = 0, stapel = [];  // Einsatz, wie er hier gerade liegt, und die Chips zum Zurücknehmen
let neueKarte = null;                         // gerade ausgeteilt, bekommt die Animation: { id, h } oder { bank: true }

function renderAll() {
  if (!state) return;
  show('tisch');
  renderKopf(); renderBank(); renderAndere(); renderMeine(); renderKnoepfe(); renderFuss(); renderUhr();
  if ($('dlg-regeln').open) { if (state.host) renderRegeln(); else $('dlg-regeln').close(); }
  if ($('dlg-rang').open) renderRang();
  if ($('dlg-menu').open) renderMenu();
  document.title = dran() ? 'Du bist dran! Blackjack' : 'Blackjack';
}
const dran = () => { const p = ichBin(); return !!p && (p.handNr != null || (state.game.phase === 'versicherung' && p.dabei && !p.vEntschieden)); };

/** Aufhören und Pause reagieren sofort, auch wenn gerade noch Karten fliegen. Sonst nähme ein zweiter Tipp alles wieder zurück. */
const wunsch = {};
const gilt = (k, p) => { const w = wunsch[k]; if (!w || !p) return !!(p && p[k]); if (!!p[k] === w.wert || Date.now() - w.um > 6000) { delete wunsch[k]; return !!p[k]; } return w.wert; };
function wuensche(k, wert) { wunsch[k] = { wert, um: Date.now() }; renderKopf(); }
function renderKopf() {
  const g = state.game, p = ichBin(), z = zuschauer(), a = $('btn-auf'), b = $('btn-pause');
  const geht = gilt('geht', p), pause = gilt('pause', p);
  a.textContent = geht ? 'Doch bleiben' : 'Aufhören'; a.classList.toggle('an', geht);
  b.hidden = !p; b.textContent = pause ? 'Weiter' : 'Pause'; b.classList.toggle('an', pause); b.disabled = geht;
  $('runde-info').textContent = z ? 'Du schaust zu' : g.runde ? `Runde ${g.runde}` : `Tisch ${state.code}`;
  $('regel-info').textContent = g.rulesNeu ? 'Gleich neue Regeln' : regelKurz(g.rules);
}

const karteHtml = (c, neu, rueck) => `<span class="bjkarte${neu ? (rueck ? ' dreht' : ' bjneu') : ''}" role="img" aria-label="${R.name(c)}">${BJKarten.html(c)}${neu && rueck ? `<span class="rueck">${BJKarten.rueck()}</span>` : ''}</span>`;
function renderBank() {
  const g = state.game, k = $('bank-karten'), n = g.bank.length, w = n ? R.wert(g.bank).summe : 0;
  k.style.setProperty('--n', Math.max(2, n));
  k.innerHTML = g.bank.map((c, i) => karteHtml(c, neueKarte && neueKarte.bank && i === n - 1, true)).join('') + (n < 2 ? '<span class="bjkarte bjfrei"></span>'.repeat(2 - n) : '');
  $('bank-wert').textContent = n ? (R.istBlackjack(g.bank) ? 'Blackjack' : w > 21 ? `${w}, überkauft` : R.punkte(g.bank)) : '';
  $('bank-wert').hidden = !n;
  $('bank').classList.toggle('kaputt', w > 21);
}

const WORT = { gewonnen: 'Gewonnen', verloren: 'Verloren', gleich: 'Gleichstand', blackjack: 'Blackjack', ueberkauft: 'Überkauft', bankblackjack: 'Bank hat Blackjack', aufgegeben: 'Aufgegeben' };
/** Kurze Erklärung zu einer abgerechneten Hand */
const ergebnisText = (h) => (h.art === 'gleich' ? 'Gleichstand' : h.art === 'bankblackjack' && !h.netto ? 'Einsatz zurück' : `${WORT[h.art]} ${plus(h.netto)}`);
/** Was neben den Punkten steht, solange noch gespielt wird */
const zustand = (h) => (h.ueberkauft ? 'Überkauft' : h.blackjack ? 'Blackjack' : h.aufgegeben ? 'Aufgegeben' : '');
const einsatzVon = (h) => h.einsatz || h.gesetzt || 0;

/* Mitspieler: Kästchen bleiben bestehen, damit Sprechblasen und Figuren nicht zucken */
const kaesten = new Map();
function renderAndere() {
  const g = state.game, me = ichBin(), ab = me ? g.plaetze.indexOf(me) + 1 : 0;
  const leute = g.plaetze.map((_, i) => g.plaetze[(ab + i) % g.plaetze.length]).filter((p) => p && p.id !== state.ich);
  // Wie am echten Tisch: Wer nach dir dran ist, sitzt links von dir, von unten nach oben. Rechts geht es oben weiter und kommt zu dir zurück.
  const anLinks = Math.ceil(leute.length / 2);
  for (const [id, k] of kaesten) if (!leute.some((p) => p.id === id)) { k.box.remove(); kaesten.delete(id); }
  leute.forEach((p, nr) => {
    const l = state.leute[p.id] || {}; let k = kaesten.get(p.id);
    if (!k) { k = { box: el('div', 'mit'), bild: el('div', 'mbild'), text: el('div', 'mtext'), haende: el('div', 'mhaende'), bubble: el('div', 'bubble') }; k.bubble.hidden = true; k.box.append(k.bild, k.text, k.haende, k.bubble); kaesten.set(p.id, k); }
    if (k.avatar !== l.avatar) { k.avatar = l.avatar; k.bild.replaceChildren(Figuren.bild(l.avatar)); }
    $(nr < anLinks ? 'links' : 'rechts').append(k.box);
    const fertig = p.ergebnis, mitspielt = p.dabei && p.haende.length;
    k.box.className = `mit${p.handNr != null ? ' bjdran' : ''}${p.fort || !l.online ? ' bjweg' : ''}${p.pause && !mitspielt ? ' pause' : ''}`;
    k.text.innerHTML = `<b>${esc(p.name)}</b><span class="${vz(p.gewinn)}">${plusKurz(p.gewinn)}</span>`;
    const klein = p.haende.length > 1;
    k.haende.dataset.n = p.haende.length;
    k.haende.innerHTML = mitspielt ? p.haende.map((h, i) => {
      const aktiv = p.handNr === i, wort = fertig ? `<em class="${vz(h.netto)}">${h.art === 'blackjack' ? 'Blackjack ' : ''}${h.netto ? plusKurz(h.netto) : 'gleich'}</em>` : `<em>${kurz(einsatzVon(h))}</em>`;
      return `<div class="mhand${aktiv ? ' aktiv' : ''}${h.ueberkauft ? ' kaputt' : ''}" aria-label="${esc(p.name)}, ${R.punkte(h.karten)} Punkte">${klein ? '' : `<span class="mks" style="--k:${h.karten.length}">${h.karten.map((c, j) => BJKarten.mini(c).replace('class="mk', `class="mk${neueKarte && neueKarte.id === p.id && neueKarte.h === i && j === h.karten.length - 1 ? ' bjneu' : ''}`)).join('')}</span>`}<b>${!h.karten.length ? '' : klein || h.fertig ? R.wert(h.karten).summe : R.punkte(h.karten)}</b>${wort}</div>`;
    }).join('') : `<div class="mwarte">${p.geht ? 'steht gleich auf' : p.fort || !l.online ? 'Verbindung weg' : p.pause ? 'Pause' : p.einsatz ? `<span class="chip c${chipFarbe(p.einsatz)}"></span>${kurz(p.einsatz)}${p.fertig ? '' : ' …'}` : p.chips < R.MIN ? 'ohne Chips' : g.phase === 'setzen' ? 'überlegt' : 'ab der nächsten Runde'}</div>`;
  });
  $('links').dataset.n = anLinks; $('rechts').dataset.n = leute.length - anLinks;
  // Allein am Tisch: gleich zeigen, wie andere dazukommen
  const allein = !leute.length;
  $('einladen').hidden = !allein; $('tisch').classList.toggle('allein', allein);
  if (allein) { $('ein-code').textContent = state.code; $('btn-ein-bot').hidden = !state.host; }
  $('zuschauer').textContent = g.zuschauer.length ? `${g.zuschauer.filter((z) => z.id !== state.ich).map((z) => z.name).join(', ')}${g.zuschauer.some((z) => z.id !== state.ich) ? ' schaut zu'.replace('schaut', g.zuschauer.filter((z) => z.id !== state.ich).length > 1 ? 'schauen' : 'schaut') : ''}` : '';
}

function renderMeine() {
  const g = state.game, p = ichBin(), box = $('meine'), n = p ? p.haende.length : 0;
  box.dataset.n = n;
  if (!p) { box.replaceChildren(); return; }
  if (!n) {
    const e = g.phase === 'setzen' ? geplant : p.einsatz;
    box.innerHTML = g.phase === 'setzen' && !p.pause && p.chips + p.einsatz >= R.MIN ? `<div class="kreis${e ? ' voll' : ''}">${e ? `${chipTurm(e)}<b>${e >= 1e5 ? kurz(e) : zahl(e)}</b>` : '<span>Dein Einsatz</span>'}</div>` : '';
    return;
  }
  const W = box.clientWidth, luecke = n > 1 ? 6 : 0, S = (W - luecke * (n - 1)) / n, H = innerHeight, breit = innerWidth >= 900 && H >= 560;
  const cw = Math.min(breit ? 122 : 92, H * (breit ? 0.13 : H < 520 ? 0.15 : H < 650 ? 0.105 : 0.112), n === 1 ? 999 : n === 2 ? S * 0.52 : S * 0.6);
  box.innerHTML = p.haende.map((h, i) => {
    const k = h.karten.length, schritt = k > 1 ? Math.min(cw * (n === 1 ? 0.74 : 0.5), (S - cw) / (k - 1)) : 0, aktiv = p.handNr === i, fertig = !!p.ergebnis, z = zustand(h), sum = h.fertig ? R.wert(h.karten).summe : R.punkte(h.karten);
    return `<div class="bjhand${aktiv ? ' aktiv' : ''}${h.ueberkauft ? ' kaputt' : ''}${h.blackjack ? ' bj' : ''}${n > 1 && !aktiv && !fertig && !h.fertig ? ' wartet' : ''}" style="--cw:${cw}px;--s:${schritt}px"><div class="bjkk" style="width:${cw + schritt * Math.max(0, k - 1)}px;height:${cw * HOCH}px">${h.karten.map((c, j) => karteHtml(c, neueKarte && neueKarte.id === p.id && neueKarte.h === i && j === k - 1).replace('<span class="', `<span style="left:${j * schritt}px" class="`)).join('')}</div>
      <div class="bjpunkte">${k ? `<b>${sum}</b>` : ''}${fertig ? '' : `<span class="chip c${chipFarbe(einsatzVon(h))}"></span><span>${n > 1 ? kurz(einsatzVon(h)) : zahl(einsatzVon(h))}</span>`}</div>${fertig ? `<div class="erg ${vz(h.netto)}">${ergebnisText(h)}</div>` : z ? `<div class="erg${h.blackjack ? ' bjgut' : h.ueberkauft ? ' bjschlecht' : ''}">${z}</div>` : ''}</div>`;
  }).join('');
}

const chipFarbe = (n) => (n >= 1000 ? 1000 : n >= 500 ? 500 : n >= 100 ? 100 : n >= 50 ? 50 : 10);
/** Der Einsatz als kleiner Stapel, höchstens fünf Chips hoch */
function chipTurm(n) { const l = []; for (const c of [1000, 500, 100, 50, 10]) while (n >= c && l.length < 5) { l.push(c); n -= c; } return `<span class="turm">${l.map((c, i) => `<span class="chip c${c}" style="--i:${i}"></span>`).join('')}</span>`; }

function leg(betrag, fertig, weg) { if (!weg && betrag > geplant) stapel.push(betrag - geplant); geplant = betrag; gesendet = Date.now(); sicher = null; send({ type: 'act', action: { type: 'setzen', betrag, fertig: !!fertig } }); renderMeine(); renderKnoepfe(); }
function renderKnoepfe() {
  const g = state.game, p = ichBin(), z = zuschauer(), box = $('knoepfe'), tipp = $('tipp'); let text = '', tt = '';
  box.replaceChildren(); box.className = 'bjknoepfe';
  const btn = (label, cls, fn, ziel = box) => { const b = el('button', 'btn ' + cls, label); b.type = 'button'; b.onclick = fn; ziel.append(b); return b; };
  /** Mit Vertippschutz gilt erst der zweite Tipp. */
  const zug = (key, cls, a, label) => btn(label, `${cls}${sicher === key ? ' sicher' : ''}`, () => { if (safeTap && sicher !== key) { sicher = key; renderKnoepfe(); } else act(a); });
  if (!p) {
    text = z && z.warten ? 'Gerade ist kein Platz frei. Du bekommst den nächsten.' : 'Du schaust zu.';
    if (z && !z.warten) btn('Hinsetzen', 'primary', () => act({ type: 'hinsetzen' }));
  } else if (p.ergebnis) {
    const e = p.ergebnis, v = e.versicherung; text = e.netto > 0 ? `Du gewinnst ${zahl(e.netto)} Chips.` : e.netto < 0 ? `Du verlierst ${zahl(-e.netto)} Chips.` : 'Du bekommst deinen Einsatz zurück.';
    if (v) text += ` Versicherung ${plus(v.netto)}.`;
    if (p.geht) tt = 'Gleich stehst du auf.';
  } else if (g.phase === 'versicherung' && p.dabei) {
    const v = p.haende[0].einsatz / 2;
    if (p.vEntschieden) text = p.versicherung ? 'Du bist versichert. Warte auf die anderen.' : 'Warte auf die anderen.';
    else { text = 'Die Bank zeigt ein Ass. Willst du dich versichern?'; zug('vn', 'primary', { type: 'versichern', ja: false }, 'Nein'); zug('vj', '', { type: 'versichern', ja: true }, `Versichern für ${kurz(v)}`); if (tippAn) tt = 'Tipp: Nicht versichern. Auf Dauer kostet das mehr Chips, als es bringt.'; }
  } else if (p.haende.length) {
    if (p.handNr != null) {
      const h = p.haende[p.handNr], b = R.kartenwert(g.bank[0]), t = R.tipp(h.karten, g.bank[0], g.zuege), Z = [['ziehen', 'Ziehen'], ['halten', 'Halten'], ['verdoppeln', 'Verdoppeln'], ['teilen', 'Teilen'], ['aufgeben', 'Aufgeben']];
      text = p.haende.length > 1 ? `Du bist dran, Hand ${p.handNr + 1} von ${p.haende.length}.` : 'Du bist dran.';
      if (sicher) text = 'Noch einmal tippen zum Bestätigen.';
      for (const [k, name] of Z) if (g.zuege.includes(k)) zug('z' + k, `${k}${tippAn && t.zug === k ? ' rat' : ''}`, { type: 'zug', zug: k }, name);
      box.dataset.n = g.zuege.length;
      if (tippAn) tt = `Tipp: ${Z.find(([k]) => k === t.zug)[1]}. ${t.grund}${R.tippGilt(g.rules) ? '' : ' (Der Tipp gilt für die Standardregeln.)'}`;
    } else {
      const d = g.plaetze.filter((x) => x && x.handNr != null);
      text = g.phase === 'austeilen' ? 'Die Karten werden ausgeteilt.' : d.length === 1 ? `${d[0].name} ist dran.` : d.length ? 'Warte auf die anderen.' : 'Die Bank ist dran.';
    }
  } else if (p.chips + p.einsatz < R.MIN && !p.einsatz) {
    text = 'Deine Chips sind alle.';
    if (g.phase === 'setzen' || !p.dabei) btn('Neue 1000 holen', 'primary', () => act({ type: 'nachholen' }));
    btn('Zuschauen', '', () => act({ type: 'zuschauen' }));
  } else if (p.pause) {
    const n = 5 - p.ohne; text = 'Du machst Pause.'; tt = n > 0 ? `Nach ${n === 1 ? 'einer weiteren Runde' : `${n} weiteren Runden`} ohne Einsatz stehst du automatisch auf.` : 'Nach dieser Runde stehst du automatisch auf.';
    btn('Weitermachen', 'primary', () => act({ type: 'pause', an: false }));
    btn('Nur zuschauen', '', () => act({ type: 'zuschauen' }));
  } else if (g.phase !== 'setzen') text = 'Die Runde läuft schon. Ab der nächsten bist du dabei.';
  else if (p.fertig) {
    const w = g.plaetze.filter((x) => x && !x.fertig && !x.pause && x.id !== p.id && x.chips + x.einsatz >= R.MIN);
    text = w.length ? `Dein Einsatz steht. Warte auf ${w.length === 1 ? w[0].name : 'die anderen'}.` : 'Dein Einsatz steht.';
    btn('Einsatz ändern', '', () => leg(p.einsatz, false, true));
  } else {
    const alles = p.chips + p.einsatz, max = R.maxEinsatz(alles);
    text = 'Leg deinen Einsatz hin.';
    box.className = 'bjknoepfe setzt';
    const reihe = el('div', 'chips'); reihe.setAttribute('role', 'group'); reihe.setAttribute('aria-label', 'Chips'); box.append(reihe);
    const rund = (text, name, ziel, aus) => { const b = el('button', 'chip cgross rund', text); b.type = 'button'; b.setAttribute('aria-label', name); b.disabled = aus; b.onclick = () => { Klang.play('bieten'); leg(ziel); }; reihe.append(b); };
    const viel = alles >= 10000; // mit vielen Chips hilft Verdoppeln mehr als der Zehner
    for (const c of viel ? R.CHIPS.slice(1) : R.CHIPS) { const b = el('button', `chip cgross c${c}`); b.type = 'button'; b.setAttribute('aria-label', `${c} Chips dazulegen`); b.disabled = geplant + c > max; b.onclick = () => { Klang.play('bieten'); leg(geplant + c); }; reihe.append(b); }
    if (viel) rund('×2', 'Einsatz verdoppeln', Math.min(max, geplant * 2), !geplant || geplant >= max);
    rund('Alles', `Alles setzen, ${zahl(max)} Chips`, max, geplant >= max);
    const u = el('div', 'reihe2'); box.append(u);
    const eben = Math.min(p.letzter, max); btn(eben ? `Wie eben, ${kurz(eben)}` : 'Wie eben', '', () => { Klang.play('bieten'); leg(eben, true); }, u).disabled = !eben;
    btn('Zurück', '', () => { const c = stapel.pop() || geplant; leg(Math.max(0, geplant - c), false, true); }, u).disabled = !geplant;
    btn('Fertig', 'primary', () => leg(geplant, true, true), u).disabled = !geplant;
  }
  if (p && p.geht && !p.ergebnis) tt = tt || 'Nach dieser Runde stehst du auf.';
  if (p && p.schaut && !p.ergebnis) tt = 'Nach dieser Runde schaust du zu.';
  $('status-text').textContent = text; $('status').classList.toggle('mine', dran());
  tipp.textContent = tt; tipp.hidden = !tt; tipp.classList.toggle('rat', tt.startsWith('Tipp'));
}

/** Sekunden bis zum Ende der Zeit, läuft im Browser mit */
function renderUhr() {
  if (!state || $('tisch').hidden) return;
  const g = state.game, p = ichBin(), mein = p && p.handNr != null ? p.rest : null, eins = g.plaetze.find((x) => x && x.handNr != null), rest = mein != null ? mein : g.phase === 'zuege' ? (g.rules.gleichzeitig ? null : eins && eins.rest) : g.phase === 'abrechnung' ? null : g.rest;
  const s = rest == null ? null : Math.max(0, Math.ceil((rest - (Date.now() - state.da)) / 1000)), max = g.phase === 'setzen' ? 15 : g.phase === 'versicherung' ? 10 : 20;
  $('uhr').hidden = s == null || s > max + 1; $('uhr').textContent = s; $('uhr').classList.toggle('knapp', s != null && s <= 5);
}
setInterval(renderUhr, 250);

let meinAvatar = null, meinBox = { bubble: null };
function renderFuss() {
  const p = ichBin() || zuschauer(), a = state.leute[state.ich].avatar, box = $('selbst');
  if (meinAvatar !== a) { meinAvatar = a; const b = el('div', 'bubble'); b.hidden = true; box.replaceChildren(Figuren.make(a), el('div', 'stext'), b); meinBox = { bubble: b }; }
  box.querySelector('.stext').innerHTML = `<b>${esc(p.name)}</b><span><i class="chip c100"></i>${zahl(p.chips)}</span><span class="${vz(p.gewinn)}">Gewinn ${Math.abs(p.gewinn) >= 1e6 ? plusKurz(p.gewinn) : plus(p.gewinn)}</span>`;
  $('btn-tipp').setAttribute('aria-pressed', String(tippAn));
}

function renderRang() {
  const g = state.game, t = $('rang'); t.replaceChildren();
  g.plaetze.filter(Boolean).sort((a, b) => b.gewinn - a.gewinn || b.runden - a.runden).forEach((p, i) => {
    const li = el('li', p.id === state.ich ? 'meinplatz' : ''); li.append(el('b', '', `${i + 1}.`), Figuren.bild((state.leute[p.id] || {}).avatar), el('span', '', p.id === state.ich ? 'Du' : p.name), el('small', '', `${p.runden} ${p.runden === 1 ? 'Runde' : 'Runden'}`), el('em', vz(p.gewinn), plus(p.gewinn))); t.append(li);
  });
}

/** Aufgestanden: kurze Übersicht, dann zurück an den Tisch oder zur Startseite */
function uebersicht(m) {
  const code = m.code, d = $('dlg-ende');
  closeDialogs(); goHome('', false); $('in-code').value = code; $('btn-join').classList.add('primary'); $('btn-create').classList.remove('primary');
  const dl = el('dl', 'bilanz');
  for (const [t, x, c] of [['Runden', m.runden], [m.gewinn < 0 ? 'Verlust' : 'Gewinn', plus(m.gewinn), vz(m.gewinn)], ['Blackjacks', m.blackjacks], ['Beste Runde', m.beste == null ? '–' : plus(m.beste), vz(m.beste || 0)]]) { const w = el('div'); w.append(el('dt', '', t), el('dd', c || '', x)); dl.append(w); }
  const row = el('div', 'btns'), b = el('button', 'btn primary', 'Wieder hinsetzen'), h = el('a', 'btn', 'Zur Kartenrunde'); h.href = '/';
  b.onclick = () => { d.close(); homeMsg('Verbinde …'); connect({ type: 'join', spiel: 'blackjack', name: m.name, code, avatar: store.get('localStorage', 'watten-figur') }); };
  row.append(b, h);
  d.replaceChildren(el('h2', '', m.grund === 'pause' ? 'Lange nicht gesetzt' : 'Schön, dass du da warst'), ...(m.grund === 'pause' ? [el('p', '', 'Du hast 5 Runden nicht gesetzt, deshalb ist dein Platz jetzt frei.')] : []), dl, el('p', 'small', 'Setzt du dich wieder an diesen Tisch, geht es mit deinem alten Stand weiter.'), row);
  d.showModal();
}

/* ---------- Emotes und Sprechblasen ---------- */
let emoteMute = !!store.get('localStorage', 'watten-emotes-stumm'), emoteUntil = 0;
function blase(id, inhalt, ms, bild) {
  if (!state) return; const d = id === state.ich ? meinBox : kaesten.get(id); if (!d || !d.bubble) return;
  const b = d.bubble; b.classList.toggle('pic', !!bild); if (bild) { b.innerHTML = inhalt; b.setAttribute('aria-label', bild); } else { b.textContent = inhalt; b.removeAttribute('aria-label'); }
  b.hidden = false; clearTimeout(d.bt); d.bt = setTimeout(() => { b.hidden = true; }, ms);
}
function showEmote(m) { const e = ZEICHEN.EMOTES[m.n]; if (!emoteMute && e) blase(m.id, e.bild ? EmoteBilder[e.bild] : e.text, ZEICHEN.EMOTE_DAUER, e.bild && e.name); }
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
  $('menu-code').textContent = state ? state.code : ''; $('btn-regeln').hidden = !(state && state.host); $('btn-schauen').hidden = !(state && ichBin());
  $('btn-emute').textContent = emoteMute ? 'Emotes wieder anzeigen' : 'Emotes stummschalten';
}
$('btn-menu').onclick = () => { closeEmotes(); renderMenu(); $('dlg-menu').showModal(); };
$('vol').oninput = () => { Klang.vol = $('vol').value / 100; $('btn-mute').textContent = 'Ton aus'; };
$('vol').onchange = () => Klang.play('karte');
$('btn-mute').onclick = () => { Klang.mute = !Klang.mute; renderMenu(); Klang.play('karte'); };
$('btn-safe').onclick = () => { safeTap = !safeTap; sicher = null; store.set('localStorage', 'watten-vertippschutz', safeTap || null); renderMenu(); if (state) renderAll(); };
$('btn-emute').onclick = () => { emoteMute = !emoteMute; store.set('localStorage', 'watten-emotes-stumm', emoteMute || null); renderMenu(); };
$('btn-stats').onclick = () => send({ type: 'stats', spiel: 'blackjack' });
function showStats(m) {
  const d = $('dlg-stats');
  d.replaceChildren(el('h2', '', 'Statistik'));
  for (const p of m.list) {
    const w = el('section', 'zahlen'), dl = el('dl');
    for (const [t, x] of [['Hände gespielt', p.haende], ['Hände gewonnen', p.gewonnen], ['Blackjacks', p.blackjacks], ['Bester Abend', p.abend == null ? '–' : plus(p.abend)], ['Beste Runde', p.runde == null ? '–' : plus(p.runde)]]) { const c = el('div'); c.append(el('dt', '', t), el('dd', '', x)); dl.append(c); }
    w.append(el('h3', '', p.name), dl); d.append(w);
  }
  if (m.gaeste.length) d.append(el('p', 'small', `Ohne Statistik, weil als Gast dabei: ${m.gaeste.join(', ')}.`));
  if (!m.konto) d.append(el('p', 'small', 'Leg auf der Startseite Name und PIN fest, dann zählt auch deine.'));
  d.append(el('p', 'small', m.durable ? 'Zählt nur Blackjack. Wird nach jeder Runde dauerhaft gespeichert.' : 'Auf diesem kostenlosen Server geht die Statistik bei jedem Neustart verloren.'));
  const f = el('form'); f.method = 'dialog'; f.append(el('button', 'btn primary', 'Schließen')); d.append(f);
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}

/* ---------- Hinweise und große Momente ---------- */
let noticeTimer;
function notice(m) {
  const n = $('notice');
  n.textContent = { away: `${m.name} hat keine Verbindung und macht Pause.`, back: `${m.name} ist wieder da.` }[m.kind] || '';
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

let toastTimer;
function toast(t, ms = 1500) { const x = $('toast'); x.textContent = t; x.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => x.classList.remove('on'), ms); }
function hinweis(t) { const n = $('notice'); n.textContent = t; n.classList.add('on'); clearTimeout(noticeTimer); noticeTimer = setTimeout(() => n.classList.remove('on'), 2600); }

/* ---------- Animationen: Ereignisse der Reihe nach in die alte Ansicht eintragen ---------- */
async function animate(e, next) {
  const g = state.game, p = e.id && g.plaetze.find((x) => x && x.id === e.id), ich = e.id === next.ich, kurz = calm.matches ? 0 : 1;
  switch (e.t) {
    case 'mischen': Klang.play('mischen'); hinweis('Die Karten werden neu gemischt.'); await wait(700 * kurz); break;
    case 'einsatz': if (!ich) Klang.play(e.fertig ? 'bieten' : 'punkte'); break;
    case 'kommt': if (!ich) hinweis(`${e.name} setzt sich dazu.`); break;
    case 'geht': if (!ich && e.sass) hinweis(e.grund === 'pause' ? `${e.name} hat lange nicht gesetzt und ist aufgestanden.` : `${e.name} ist aufgestanden.`); break;
    case 'schaut': if (!ich) hinweis(`${e.name} schaut jetzt zu.`); break;
    case 'gastgeber': hinweis(ich ? 'Du bist jetzt Gastgeber.' : `${e.name} ist jetzt Gastgeber.`); break;
    case 'los': {
      const da = next.game.plaetze;
      state = { ...state, game: { ...next.game, phase: 'austeilen', bank: [], zuege: [], rest: null, plaetze: da.map((x) => { const alt = x && g.plaetze.find((y) => y && y.id === x.id), ein = alt ? alt.einsatz : 0; return x && { ...x, ergebnis: null, handNr: null, versicherung: 0, gewinn: alt ? alt.gewinn : x.gewinn, einsatz: 0, haende: x.dabei ? [{ karten: [], einsatz: x.letzter || ein }] : [] }; }) } };
      neueKarte = null; renderAll(); Klang.play('punkte'); await wait(150 * kurz); break;
    }
    case 'karte': {
      if (!p) break;
      const h = p.haende[e.h]; if (!h) break;
      h.karten = [...h.karten, e.k]; neueKarte = { id: e.id, h: e.h };
      if (ich) renderMeine(); else renderAndere();
      Klang.play('geben'); await wait((g.phase === 'austeilen' ? 210 : 260) * kurz); neueKarte = null; break;
    }
    case 'bank': {
      g.bank = [...g.bank, e.k]; neueKarte = { bank: true }; renderBank(); if (g.phase !== 'austeilen') { for (const x of g.plaetze) if (x) x.handNr = null; $('status-text').textContent = 'Die Bank ist dran.'; $('knoepfe').replaceChildren(); $('tipp').hidden = true; }
      Klang.play(g.bank.length > 1 ? 'karte' : 'geben'); await wait((g.phase === 'austeilen' ? 260 : 560) * kurz); neueKarte = null; break;
    }
    case 'verdoppelt': if (p) { p.haende[e.h].einsatz = e.betrag; if (ich) renderMeine(); else renderAndere(); Klang.play('bieten'); await wait(200 * kurz); } break;
    case 'geteilt': if (p) { const h = p.haende[e.h]; p.haende = [...p.haende.slice(0, e.h), { ...h, karten: [h.karten[0]] }, { karten: [h.karten[1]], einsatz: h.einsatz }, ...p.haende.slice(e.h + 1)]; if (ich) renderMeine(); else renderAndere(); Klang.play('bieten'); await wait(300 * kurz); } break;
    case 'versichert': Klang.play('bieten'); break;
    case 'halten': if (e.zeit && ich) hinweis('Zeit abgelaufen, deine Hand wird gehalten.'); if (!e.zeit) Klang.play('halten'); break;
    case 'blackjack': if (p) { p.haende[0].blackjack = true; if (ich) { renderMeine(); moment(`<div class="gross bjm"><b>Blackjack!</b></div>`, 1300, 'treffer'); await wait(750 * kurz); } else { renderAndere(); Klang.play('treffer'); await wait(250 * kurz); } } break;
    case 'ueberkauft': if (p) { p.haende[e.h].ueberkauft = true; if (ich) renderMeine(); else renderAndere(); Klang.play('klopfen'); await wait(400 * kurz); } break;
    case 'abrechnung': { const m = e.liste.find((x) => x.id === next.ich); await wait(300 * kurz); Klang.play(m && m.netto > 0 ? 'stich' : 'punkte'); break; }
    case 'nachgeholt': if (ich) { Klang.play('stich'); toast('Du hast 1000 neue Chips.', 1800); } break;
  }
}
