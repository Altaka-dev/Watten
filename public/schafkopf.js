'use strict';
/*
 * Oberfläche für Schafkopf. Alle Regeln und Karten verwaltet der Server; hier wird nur angezeigt.
 * Verbindung, Konto, Figuren, Emotes und Hinweise arbeiten wie bei den andern Spielen.
 */
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const R = SKREGELN;
const HOCH = 600 / 340;     // Höhe zu Breite einer Karte

['EO', 'GO', 'HO', 'SO', 'EU'].forEach((c, i) => { const d = el('div'); d.innerHTML = Cards.svg(c); d.style.transform = `rotate(${(i - 2) * 13}deg)`; $('fan').append(d); });

/* ---------- Speicher ---------- */
const store = {
  get(area, k) { try { return JSON.parse(window[area].getItem(k)); } catch { return null; } },
  set(area, k, v) { try { v == null ? window[area].removeItem(k) : window[area].setItem(k, JSON.stringify(v)); } catch { /* privat */ } },
};
let session = store.get('sessionStorage', 'schafkopf');     // dieser Tab
const saved = store.get('localStorage', 'schafkopf');       // dieses Gerät
const wattenName = (store.get('localStorage', 'watten') || {}).name;
let konto = store.get('localStorage', 'watten-konto');       // { name, key }, gilt für alle Spiele
function remember(s) { session = s; store.set('sessionStorage', 'schafkopf', s); store.set('localStorage', 'schafkopf', s); }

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
    if (session && !outbox.some((m) => ['create', 'join', 'resume'].includes(m.type))) outbox.unshift({ type: 'resume', spiel: 'schafkopf', code: session.code, token: session.token });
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
    case 'replaced': wanted = false; ws = null; session = null; store.set('sessionStorage', 'schafkopf', null); goHome('Du spielst jetzt in einem anderen Fenster weiter.', true); break;
  }
}

/* ---------- Bildschirme ---------- */
function show(id) { document.body.classList.toggle('playing', id === 'tisch'); for (const s of ['home', 'lobby', 'tisch']) $(s).hidden = s !== id; }
function homeMsg(t) { $('home-msg').textContent = t || ''; }
function closeDialogs() { for (const d of document.querySelectorAll('dialog[open]')) d.close(); }
function goHome(msg, keepSaved) {
  if (session && !keepSaved) store.set('localStorage', 'schafkopf', null);
  session = null; store.set('sessionStorage', 'schafkopf', null);
  state = null; queue.length = 0; $('btn-resume').hidden = true; $('offline').hidden = true;
  document.title = 'Schafkopf'; show('home'); homeMsg(msg);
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
  connect({ type: join ? 'join' : 'create', spiel: 'schafkopf', name, avatar, ...(join ? { code } : {}) });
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
$('btn-meine').onclick = async () => { try { const m = await frage({ type: 'stats', spiel: 'schafkopf' }); $('dlg-konto').close(); showStats(m); } catch (e) { toast(e.message, 3000); } };
document.querySelectorAll('dialog .zu').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
renderKonto();


$('btn-resume').onclick = () => { homeMsg('Verbinde …'); session = saved; connect({ type: 'resume', spiel: 'schafkopf', code: saved.code, token: saved.token }); };
if (session) connect();
else if (saved && saved.token && (!urlCode || urlCode === saved.code)) { $('btn-resume').hidden = false; $('btn-resume').textContent = `Am Tisch ${saved.code} weiterspielen`; }

$('btn-copy').onclick = async () => {
  const link = `${location.origin}/schafkopf?tisch=${state.code}`;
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
  store.set('sessionStorage', 'schafkopf', null); location.href = location.pathname;
};
function openRules() { regelText(state.game ? state.game.rules : state.rules); $('dlg-rules').showModal(); $('dlg-rules').scrollTop = 0; }
$('btn-rules').onclick = () => { $('dlg-menu').close(); openRules(); };
$('btn-lobby-rules').onclick = openRules;
$('btn-regeln').onclick = () => { renderRegeln(); $('dlg-regeln').showModal(); $('dlg-regeln').scrollTop = 0; };
$('dlg-runde').addEventListener('cancel', (e) => e.preventDefault());
$('dlg-claim').addEventListener('cancel', (e) => e.preventDefault());

/* ---------- Lernhilfe: Begriffe zum Antippen ---------- */
let lernen = store.get('localStorage', 'schafkopf-lernhilfe') !== false; // jeder für sich, anfangs an
const BEGRIFFE = {
  Schmieren: ['Schmieren', 'Du legst eine Karte mit vielen Augen, also Sau oder Zehn, auf einen Stich, den dein Partner macht. So zählen die Augen für eure Seite.'],
  Schneider: ['Schneider', 'Eine Seite verliert besonders hoch. Hat die Spielerseite beim Sieg mindestens 91 Augen oder die Gegenseite mindestens 90, gibt es einen Punkt dazu.'],
  Schwarz: ['Schwarz', 'Eine Seite macht alle acht Stiche. Das gibt zwei Punkte dazu und ersetzt den Schneider.'],
  Laufende: ['Laufende', 'Hat eine Seite nach dem Austeilen die höchsten Trümpfe ohne Lücke, zählt jeder davon einen Punkt extra, und zwar für den Gewinner. Beim Sauspiel und Solo ab drei, bei Wenz, Geier, Farbwenz und Farbgeier ab zwei.'],
  Davonlaufen: ['Davonlaufen', 'Wer die gerufene Sau und insgesamt mindestens vier Karten dieser Farbe hat, darf beim ersten Mal eine kleinere davon anspielen. Danach ist die Sau eine normale Karte.'],
  Augen: ['Augen', 'So viel sind die Karten im Stich wert: Sau 11, Zehn 10, König 4, Ober 3, Unter 2, der Rest nichts. Zusammen sind es 120.'],
  Trumpf: ['Trumpf', 'Trümpfe stechen alle anderen Karten. Beim Sauspiel sind das alle Ober, alle Unter und Herz. Beim Wenz nur die Unter, beim Geier nur die Ober. Beim Solo Ober, Unter und die angesagte Farbe. Farbwenz und Farbgeier sind wie Wenz und Geier, aber mit einer Trumpffarbe dazu.'],
  Kontra: ['Kontra und Retour', 'Glaubt ein Gegner, dass der Spieler verliert, gibt er Kontra. Dann zählt alles doppelt. Gibt der Spieler Retour, zählt es vierfach.'],
};
const WORT = /\b(Schmieren|schmieren|Schneider|Schwarz|Laufende|Davonlaufen|Kontra)\b/;
/** Text, in dem bekannte Begriffe angetippt werden können, solange die Lernhilfe an ist. */
function lernText(ziel, text) {
  if (!lernen) { ziel.textContent = text; return ziel; }
  ziel.replaceChildren(...text.split(WORT).map((t, i) => {
    if (i % 2 === 0) return document.createTextNode(t);
    const b = el('button', 'begriff', t); b.type = 'button'; b.onclick = (e) => { e.stopPropagation(); openBegriff(t[0].toUpperCase() + t.slice(1)); }; return b;
  }));
  return ziel;
}
/** Alle Trümpfe des laufenden Spiels als Karten, der stärkste zuerst. Vor der Ansage wie beim Sauspiel. */
function trumpfTafel() {
  const g = state && state.game, sp = (g && g.spiel) || { art: 'sauspiel' }, { herren } = R.ARTEN[sp.art], f = R.trumpffarbe(sp), box = el('div', 'folge');
  box.append(el('h3', '', `Trümpfe beim ${sp.art === 'sie' ? 'Solo' : sp.sau ? 'Sauspiel' : R.spielName(sp)}`), el('p', '', `Links ist am stärksten. ${herren === 'U' ? 'Bei den Untern' : herren === 'O' ? 'Bei den Obern' : 'Bei Obern und Untern'} gilt immer: Eichel, Laub, Herz, Schell.`));
  const reihe = (t, karten) => { const z = el('div', 'folge-reihe'), k = el('div', 'kk'); k.innerHTML = karten.map((c) => Cards.svg(c)).join(''); z.append(el('b', '', t), k); box.append(z); };
  const alle = R.truempfe(sp), name = { O: 'Ober', U: 'Unter' }; let n = 1;
  for (const w of herren) reihe(`${n++}. ${name[w]}`, alle.filter((c) => c[1] === w));
  if (f) reihe(`${n}. ${R.FARBNAME[f]}`, alle.filter((c) => !herren.includes(c[1])));
  if (herren.length === 1) box.append(el('p', '', `${herren === 'U' ? 'Ober' : 'Unter'} sind beim ${R.ARTEN[sp.art].name} ${f ? `nur in ${R.FARBNAME[f]} Trumpf und stehen dort` : 'kein Trumpf und stehen in ihrer Farbe'} zwischen König und Neun.`));
  return box;
}
/** Kurz, was man spielen kann, von niedrig nach hoch. Nur was am Tisch eingeschaltet ist. */
function spielTafel() {
  const r = (state && state.rules) || R.STANDARD, box = el('div', 'arten'), T = [
    ['Sauspiel', 'Zwei gegen zwei. Du rufst eine Sau, und wer sie hat, spielt mit dir. Trumpf sind Ober, Unter und Herz.'],
    r.farbgeier && ['Farbgeier', 'Allein gegen drei. Trumpf sind die Ober und eine Farbe, die du wählst.'],
    r.farbwenz && ['Farbwenz', 'Allein gegen drei. Trumpf sind die Unter und eine Farbe, die du wählst.'],
    r.geier && ['Geier', 'Allein gegen drei. Trumpf sind nur die vier Ober.'],
    ['Wenz', 'Allein gegen drei. Trumpf sind nur die vier Unter.'],
    ['Solo', 'Allein gegen drei. Trumpf sind Ober, Unter und eine Farbe, die du wählst.'],
    r.tout && ['Wenz-Tout und Solo-Tout', 'Wie Wenz und Solo, aber du musst alle acht Stiche machen. Zählt doppelt.'],
    ['Sie', 'Alle Ober und Unter auf einer Hand. Sofort gewonnen.'],
    r.weiter === 'ramsch' && ['Ramsch', 'Kommt, wenn niemand spielen will. Jeder für sich, und wer die meisten Augen hat, verliert.'],
  ].filter(Boolean);
  box.append(el('h3', '', 'Spielarten'), el('p', '', `Von niedrig nach hoch${r.weiter === 'ramsch' ? ', Ramsch steht außer der Reihe' : ''}.`), ...T.map(([t, x]) => { const p = el('p'); p.append(el('b', '', `${t}: `), x); return p; }), el('h3', '', 'Begriffe'));
  return box;
}
function openBegriff(k) {
  const d = $('dlg-begriffe'), box = el('div', 'begriffe');
  for (const [id, [t, x]] of Object.entries(BEGRIFFE)) { const p = el('details'); p.name = 'begriff'; p.open = id === k; p.append(el('summary', '', t), el('p', '', x)); box.append(p); }
  $('begriffe').replaceChildren(...(k ? [box] : [trumpfTafel(), spielTafel(), box]));
  if (!d.open) d.showModal();
  if (!k) d.scrollTop = 0; // sonst springt der Browser zur ersten antippbaren Zeile
}
$('btn-begriffe').onclick = $('i-folge').onclick = () => openBegriff();
$('btn-lern').onclick = () => { lernen = !lernen; store.set('localStorage', 'schafkopf-lernhilfe', lernen ? null : false); renderMenu(); if (state && state.game) renderAll(); };

/* ---------- Regeln: Auswahl und Erklärung ---------- */
const anders = (r) => R.SCHALTER.filter((s) => r[s.id] !== s.werte[0][0]);
/** Eingeschaltete Zusatzspiele: Farbgeier, Farbwenz, Geier. */
const extras = (r) => R.ANSAGBAR.filter((a) => R.ARTEN[a].extra && r[a]);
const regelKurz = (r) => [r.spiele ? `${r.spiele} Spiele` : 'ohne Ende', r.weiter === 'ramsch' && 'mit Ramsch', !r.kontra && 'ohne Kontra', !r.laufende && 'ohne Laufende', !r.tout && 'ohne Tout', ...R.ANSAGBAR.filter((a) => R.ARTEN[a].extra && !r[a]).map((a) => `ohne ${R.ARTEN[a].name}`)].filter(Boolean).join(', ');
function renderRegeln() {
  const r = state.rules, fokus = document.activeElement && document.activeElement.dataset.k;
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
  if (fokus) { const b = $('dlg-regeln').querySelector(`[data-k="${fokus}"]`); if (b) b.focus(); }
}
function regelText(r) {
  const T = [
    ['Ziel', 'Hol mit deiner Seite genug Augen. Die Spielerseite gewinnt ab 61 von 120 Augen, die Gegenseite schon ab 60.'],
    ['Karten', 'Ihr seid zu viert, jeder hat acht Karten. Augen: Sau 11, Zehn 10, König 4, Ober 3, Unter 2, Neun, Acht und Sieben 0.'],
    ['Sauspiel', 'Zwei gegen zwei. Trumpf sind alle Ober, dann alle Unter, jeweils Eichel, Laub, Herz, Schell, danach Herz von der Sau bis zur Sieben. Der Spieler ruft eine Sau, und wer sie hat, ist sein Partner.'],
    ['Wenz', 'Einer gegen drei. Trumpf sind nur die vier Unter. Herz ist eine normale Farbe. Ober stehen in ihrer Farbe zwischen König und Neun.'],
    r.geier && ['Geier', 'Wie der Wenz, aber Trumpf sind nur die vier Ober. Unter stehen in ihrer Farbe zwischen König und Neun.'],
    r.farbwenz && ['Farbwenz', 'Einer gegen drei. Trumpf sind die vier Unter und danach die Farbe, die der Spieler wählt: Sau, Zehn, König, Ober, Neun, Acht, Sieben. Du brauchst mindestens eine Karte dieser Farbe, die kein Unter ist.'],
    r.farbgeier && ['Farbgeier', 'Einer gegen drei. Trumpf sind die vier Ober und danach die Farbe, die der Spieler wählt: Sau, Zehn, König, Unter, Neun, Acht, Sieben. Du brauchst mindestens eine Karte dieser Farbe, die kein Ober ist.'],
    ['Solo', 'Einer gegen drei. Wie beim Sauspiel, aber statt Herz ist die gewählte Farbe Trumpf. Auch Herz geht. Du brauchst mindestens eine Karte dieser Farbe, die kein Ober oder Unter ist.'],
    ['Andere Farben', `Beim Sauspiel und Solo gilt: Sau, Zehn, König, Neun, Acht, Sieben. Beim Wenz${r.farbwenz ? ' und Farbwenz' : ''} kommt der Ober nach dem König.${r.geier || r.farbgeier ? ` Beim ${[r.geier && 'Geier', r.farbgeier && 'Farbgeier'].filter(Boolean).join(' und ')} kommt der Unter nach dem König.` : ''}`],
    r.tout && ['Tout', 'Wenz oder Solo mit dem Versprechen, alle acht Stiche zu machen. Klappt das nicht, verlierst du. Es zählt doppelt, Schneider und Schwarz gibt es nicht.' + (extras(r).length ? ' Geier, Farbwenz und Farbgeier gibt es nicht als Tout.' : '')],
    ['Sie', `Alle vier Ober und alle vier Unter auf einer Hand. Das wird sofort aufgedeckt und ist gewonnen. Es gibt ${r.laufende ? 52 : 20} Punkte von jedem.`],
    ['Ansagen', `Links vom Geber beginnt es. Jeder sagt „Weiter“ oder „Ich spiele“. Willst du nach einem andern spielen, brauchst du eine höhere Spielart. Die Reihenfolge ist ${R.ANSAGBAR.filter((a) => (!R.ARTEN[a].extra || r[a]) && (!R.ARTEN[a].tout || r.tout)).map((a) => R.ARTEN[a].name).join(', ')}. Der andere gibt ab oder hält dagegen, bis einer nachgibt. Bei gleicher Spielart hat Vorrang, wer früher sitzt.`],
    ['Alle sagen „Weiter“', r.weiter === 'ramsch' ? 'Dann wird Ramsch gespielt.' : 'Dann wird neu gegeben, und der Nächste ist Geber. Das zählt nicht als Spiel.'],
    ['Sau rufen', 'Du kannst Eichel, Laub oder Schell rufen, nie Herz. Die Sau darfst du nicht selbst haben, und du brauchst eine Karte dieser Farbe, die kein Ober oder Unter ist.'],
    ['Gerufene Sau', 'Wird ihre Farbe zum ersten Mal angespielt, muss die Sau gelegt werden. Spielst du als Partner des Spielers diese Farbe selbst an, muss es die Sau sein. Vorher darfst du sie nicht abwerfen, außer sie ist deine letzte Karte.'],
    ['Davonlaufen', 'Hast du mindestens vier Karten der gerufenen Farbe mit der Sau, darfst du beim ersten Mal eine kleinere davon anspielen. Danach ist die Sau eine normale Karte.'],
    ['Bedienen', 'Ist Trumpf angespielt, musst du Trumpf legen. Ist eine Farbe angespielt, musst du diese Farbe legen. Hast du nichts davon, darfst du alles legen. Stechen musst du nie. Trümpfe zählen nie als Karten ihrer Farbe.'],
    ['Stich', 'Der höchste Trumpf gewinnt. Liegt keiner, gewinnt die höchste Karte der angespielten Farbe. Wer den Stich macht, spielt als Nächster aus.'],
    r.kontra && ['Kontra', 'Solange höchstens die erste Karte liegt, darf ein Gegner Kontra geben. Dann zählt alles doppelt. Der Spieler darf vor der zweiten Karte mit Retour antworten, dann zählt es vierfach.'],
    ['Punkte', `Sauspiel 1, ${liste(['Wenz', ...extras(r).map((a) => R.ARTEN[a].name).reverse(), 'Solo'])} je 5. Schneider gibt 1 dazu, Schwarz 2. Beim Sauspiel zahlt jeder Verlierer an einen Gewinner. Wer allein spielt, bekommt den Betrag von jedem der drei oder zahlt ihn an jeden.`],
    ['Schneider und Schwarz', 'Schneider: Die Spielerseite gewinnt mit mindestens 91 Augen, die Gegenseite mit mindestens 90. Schwarz: Eine Seite macht alle acht Stiche. Dann zählt der Schneider nicht extra.'],
    r.laufende && ['Laufende', `Hat eine Seite nach dem Austeilen die höchsten Trümpfe ohne Lücke, gibt jeder 1 Punkt dazu. Beim Sauspiel ab 3 und höchstens 14, beim Solo ab 3 und höchstens 8, beim Wenz${r.geier ? ' und Geier' : ''} ab 2 und höchstens 4${r.farbwenz || r.farbgeier ? `, beim ${[r.farbwenz && 'Farbwenz', r.farbgeier && 'Farbgeier'].filter(Boolean).join(' und ')} ab 2 und höchstens 8` : ''}. Sie zählen immer für den Gewinner.`],
    r.weiter === 'ramsch' && ['Ramsch', 'Jeder spielt für sich, Trumpf wie beim Sauspiel. Wer die meisten Augen hat, zahlt jedem 1 Punkt. Bei gleichen Augen verliert, wer mehr Stiche hat, dann mehr Trümpfe, dann den höchsten Trumpf. Jeder Spieler ohne Stich verdoppelt. Wer alle acht Stiche macht, bekommt von jedem 7 Punkte.'],
  ].filter(Boolean);
  $('regeltext').replaceChildren(el('p', 'regelname', `Eingestellt: ${regelKurz(r)}.`), ...T.map(([t, x]) => { const p = el('p'); p.append(el('b', '', t + ': '), x); return p; }));
}

/* ---------- Kartendesign wählen ---------- */
function renderBlatt() {
  $('blaetter').replaceChildren(...Object.entries(Cards.DECKS).map(([id, d]) => {
    const b = el('button', `vorlage blatt${Cards.deck === id ? ' an' : ''}`), f = el('div', 'blattfan'), t = el('div');
    b.type = 'button'; b.setAttribute('aria-pressed', String(Cards.deck === id));
    for (const c of d.schau) { const i = el('img', 'kb'); i.src = Cards.url(c, id); i.alt = ''; f.append(i); }
    const fehlt = Object.keys(Cards.SUIT).filter((s) => !d.farben.includes(s)).map((s) => Cards.SUIT[s]);
    t.append(el('strong', '', d.name), el('span', '', fehlt.length ? `${fehlt.join(', ').replace(/, ([^,]+)$/, ' und $1')} kommen noch, bis dahin im klassischen Design.` : 'Das ganze Blatt.'));
    b.append(f, t); b.onclick = () => { Cards.waehle(id); renderBlatt(); $('blaetter').querySelector('.an').focus(); };
    return b;
  }));
}
$('btn-blatt').onclick = $('btn-lobby-blatt').onclick = () => { if ($('dlg-menu').open) $('dlg-menu').close(); renderBlatt(); $('dlg-blatt').showModal(); };

/* ---------- Figur wählen ---------- */
function openAvatars() { renderAvatars(); $('dlg-avatar').showModal(); }
function renderAvatars() {
  const mine = state.players[state.seat].avatar;
  $('avatars').replaceChildren(...ZEICHEN.AVATARE.map((a) => {
    const by = state.players.find((p, i) => p && i !== state.seat && !p.bot && p.avatar === a.id);
    const b = el('button', `awahl${a.id === mine ? ' mein' : ''}`); b.append(Figuren.bild(a.id), el('span', '', by ? by.name : a.name));
    b.disabled = !!by; b.setAttribute('aria-pressed', String(a.id === mine));
    b.onclick = () => { store.set('localStorage', 'watten-figur', a.id); send({ type: 'avatar', id: a.id }); $('dlg-avatar').close(); };
    return b;
  }));
}

/* ---------- Tisch vor dem Spiel ---------- */
function renderLobby() {
  $('lobby-code').textContent = state.code;
  $('plaetze').replaceChildren(...state.players.map((p, i) => {
    const mein = i === state.seat, w = el('div', `platz${p ? '' : ' frei'}${mein ? ' ich' : ''}`), b = el('button', 'sit');
    b.append(p ? Figuren.bild(p.avatar) : el('span', 'leer'), el('span', '', p ? p.name : 'Frei'));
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
  const frei = state.players.filter((p) => !p).length;
  $('btn-bot').hidden = !state.host || !frei;
  $('btn-start').hidden = !state.host;
  $('lobby-msg').textContent = !state.host ? 'Der Gastgeber startet das Spiel.' : frei ? (frei === 1 ? 'Den freien Platz übernimmt ein Bot.' : 'Die freien Plätze übernehmen Bots.') : '';
}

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
    if (!state || !state.game || !m.game || m.game.turn !== state.game.turn || neu) { gehoben = null; sicher = null; wahlArt = null; }
    state = m;
    renderAll(m.events);
  }
  pumping = false;
}

/* ---------- Anzeige ---------- */
const nm = (seat, s = state) => (s.players[seat] ? s.players[seat].name : '?');
const liste = (n) => n.join(', ').replace(/, ([^,]+)$/, ' und $1');
const ichOder = (i, s = state) => (i === s.seat ? 'Du' : nm(i, s));
const mitVorzeichen = (p) => (p > 0 ? `+${p}` : String(p).replace('-', '−'));
const minus = (p) => String(p).replace('-', '−');
// Plätze der andern im Uhrzeigersinn ab links von mir (0 bis 1) und wo ihre Karte im Stich liegt, in Kartenbreiten
const PLATZ = [[null, [0, 0.55]], [[0, 0.8], [-0.86, 0.06]], [[0.5, 0], [0, -0.55]], [[1, 0.8], [0.86, 0.06]]];
const platzVon = (seat, s = state) => PLATZ[(seat - s.seat + 4) % 4];
const EIN = { sauspiel: 'ein Sauspiel', wenz: 'einen Wenz', geier: 'einen Geier', farbwenz: 'einen Farbwenz', farbgeier: 'einen Farbgeier', solo: 'ein Solo', wenztout: 'einen Wenz-Tout', solotout: 'ein Solo-Tout' };

let gehoben = null;         // Karte, die beim Vertippschutz auf den zweiten Tipp wartet
let sicher = null;          // Knopf, der auf den zweiten Tipp wartet
let wahlArt = null;         // Spielart, für die gerade Farbe oder Sau gesucht wird
let safeTap = !!store.get('localStorage', 'watten-vertippschutz');

function renderAll(events = []) {
  if (!state) return;
  if (Abend.zeig(state)) return; // Spieleabend: gleich geht es los
  renderClaims();
  if (!state.game) { document.title = 'Schafkopf'; for (const d of ['dlg-runde', 'dlg-verlauf']) if ($(d).open) $(d).close(); show('lobby'); renderLobby(); return; }
  show('tisch');
  renderInfo(); renderSitze(); renderKnoepfe(); renderHand(events); renderMitte(); masse(); renderLetzter(); renderRunde();
  $('btn-begriffe').hidden = !lernen;
  document.title = ichDran() ? 'Du bist dran! Schafkopf' : 'Schafkopf';
}
/** Wartet das Spiel gerade auf mich? */
const ichDran = (g = state.game, me = state.seat) => g.turn === me;
const spieltGerade = (g) => ['spiel', 'pause', 'stichende'].includes(g.phase);

/** Oben steht immer: was gespielt wird, wer spielt, welche Sau gerufen ist, Kontra. */
function renderInfo() {
  const g = state.game, sp = g.spiel, a = $('i-spiel'), b = $('i-neben');
  if (!sp) a.textContent = g.fuehrt != null && g.phase !== 'zusammen' ? `${ichOder(g.fuehrt)} ${g.fuehrt === state.seat ? 'willst' : 'will'} spielen${g.mindest > 1 ? `, mindestens ${R.ARTEN[R.artMitRang(g.mindest)].name}` : ''}` : 'Wer spielt?';
  else if (sp.art === 'ramsch') a.textContent = 'Ramsch, jeder für sich';
  else {
    const f = sp.sau ? sp.sau[0] : sp.farbe;
    a.replaceChildren(el('span', 'wer', ichOder(g.spieler)), el('span', 'was', sp.sau ? 'Sauspiel auf ' : sp.art === 'sie' ? 'Sie!' : sp.farbe ? '' : R.ARTEN[sp.art].name));
    if (f) { a.lastChild.insertAdjacentHTML('beforeend', Cards.icon(f)); a.lastChild.append(sp.sau ? R.name(sp.sau) : R.spielName(sp)); }
  }
  const h = $('i-folge'); h.hidden = !lernen; // Lernhilfe: Stärke der Ober und Unter
  h.innerHTML = `<span>${sp ? { U: 'Unter', O: 'Ober', OU: 'Ober vor Unter' }[R.ARTEN[sp.art].herren] : 'Ober vor Unter'}, jeweils</span>${R.FARBEN.map((f) => Cards.icon(f)).join('<i>&gt;</i>')}`;
  h.setAttribute('aria-label', 'Reihenfolge der Trümpfe: Eichel, Laub, Herz, Schell. Antippen für alle Trümpfe.');
  const n = [`Spiel ${g.nr}${g.spieleGesamt ? ` von ${g.spieleGesamt}` : ''}`];
  if (spieltGerade(g)) n.push(`Stich ${g.stichNr} von 8`);
  b.replaceChildren(el('span', '', n.join(', ')));
  if (g.kontra != null) b.append(el('b', '', g.retour ? 'Retour, zählt vierfach' : `Kontra von ${g.kontra === state.seat ? 'dir' : nm(g.kontra)}`));
}

/* Jeder Platz wird einmal aufgebaut und danach nur aktualisiert, damit die Figuren nicht zucken. */
let sitze = [], sitzKey = '';
function baueSitze() {
  const key = `${state.code}/${state.seat}/${state.players.map((p) => p.avatar).join()}`;
  if (key === sitzKey) return;
  sitzKey = key; $('leute').replaceChildren();
  sitze = state.players.map((p, i) => {
    const ich = i === state.seat, box = ich ? $('selbst') : el('div', 'sitz'), d = { box, fig: Figuren.make(p.avatar), schild: el('div', 'schild'), rolle: el('div', 'rolle'), notiz: el('div', 'notiz'), bubble: el('div', 'bubble'), geber: el('span', 'geber', 'Geber') };
    d.bubble.hidden = true;
    const text = el('div', 'stext'); text.append(d.schild, d.rolle, d.notiz);
    box.replaceChildren(d.fig, text, d.geber, d.bubble);
    if (!ich) { const [[x, y]] = platzVon(i); box.style.setProperty('--x', x); box.style.setProperty('--y', y); $('leute').append(box); }
    return d;
  });
}
const gesagt = (x) => (!x ? '' : { weiter: 'Weiter', spiele: 'Ich spiele', hoeher: `Hätte ${EIN[x.art]}`, halten: 'Hält dagegen', abgeben: 'Gibt ab' }[x.was]);
function renderSitze() {
  const g = state.game, me = state.seat; baueSitze();
  state.players.forEach((p, i) => {
    const d = sitze[i], dran = ichDran(g, i) && ['ansage', 'wahl', 'spiel'].includes(g.phase), geheim = i === me && g.ichPartner && g.partner == null;
    d.box.className = `${i === me ? 'selbst' : `sitz ${['', 'links', 'oben', 'rechts'][(i - me + 4) % 4]}`}${dran ? ' dran' : ''}${p.online ? '' : ' weg'}`;
    d.schild.textContent = p.name;
    d.geber.hidden = g.geber !== i;
    d.rolle.textContent = g.spiel && i === g.spieler ? 'Spieler' : g.partner === i || geheim ? 'Partner des Spielers' : g.kontra === i ? 'Kontra' : '';
    d.rolle.className = `rolle${g.spiel && i === g.spieler ? ' spieler' : g.partner === i || geheim ? ' partner' : ''}`; d.rolle.hidden = !d.rolle.textContent;
    const st = g.stiche[i];
    d.notiz.textContent = p.standin ? 'Bot vertritt' : !p.online ? 'getrennt' : !g.spiel || g.phase === 'wahl' ? gesagt(g.gesagt[i]) || `${minus(g.stand[i])} Punkte` : st === 1 ? '1 Stich' : `${st} Stiche`;
  });
}

function renderKnoepfe() {
  const g = state.game, me = state.seat, box = $('knoepfe'), mine = ichDran(), sp = g.spiel; let text = '';
  box.replaceChildren(); box.className = 'knoepfe3';
  const btn = (label, cls, fn) => { const b = el('button', 'btn ' + cls, label); b.onclick = fn; box.append(b); return b; };
  /** Mit Vertippschutz gilt erst der zweite Tipp. */
  const zug = (key, cls, a, label) => btn(label, `${cls}${sicher === key ? ' sicher' : ''}`, () => { if (safeTap && sicher !== key) { sicher = key; renderKnoepfe(); } else act(a); });
  const mitFarbe = (b, f) => { b.insertAdjacentHTML('afterbegin', Cards.icon(f)); return b; };
  if (state.players[me].standin) { text = 'Ein Bot spielt gerade für dich.'; btn('Selber weiterspielen', 'primary', () => send({ type: 'back' })); }
  else if (g.phase === 'ansage') {
    const o = g.optionen;
    if (!mine) text = g.duell && g.turn === g.fuehrt ? `${nm(g.duell.wer)} hätte ${EIN[R.artMitRang(g.duell.rang)]}. ${nm(g.turn)} überlegt.` : `${nm(g.turn)} überlegt.`;
    else if (o.abgeben) {
      text = `${nm(g.duell.wer)} hätte ${EIN[R.artMitRang(g.duell.rang)]}. Hältst du dagegen?`;
      zug('ab', '', { type: 'abgeben' }, 'Abgeben');
      if (o.halten) zug('ha', 'primary', { type: 'halten' }, 'Dagegenhalten'); else text = `${nm(g.duell.wer)} hätte ${EIN[R.artMitRang(g.duell.rang)]}. Dafür reicht dein Blatt nicht.`;
    } else if (o.spiele) { text = 'Willst du spielen?'; zug('we', '', { type: 'weiter' }, 'Weiter'); zug('sp', 'primary', { type: 'spiele' }, 'Ich spiele'); }
    else {
      text = o.hoeher.length ? `${nm(g.fuehrt)} will spielen${g.mindest > 1 ? ` und hält ${EIN[R.artMitRang(g.mindest)]}` : ''}. Hättest du etwas Höheres?` : `${nm(g.fuehrt)} will spielen. Etwas Höheres hast du nicht.`;
      zug('we', o.hoeher.length ? '' : 'primary', { type: 'weiter' }, 'Weiter');
      for (const art of o.hoeher) zug('h' + art, '', { type: 'hoeher', art }, R.ARTEN[art].name);
    }
  } else if (g.phase === 'wahl') {
    if (!mine) text = `${nm(g.turn)} sagt gleich das Spiel an.`;
    else if (!wahlArt) {
      text = 'Was spielst du?';
      for (const art of g.wahl) { const a = R.ARTEN[art]; if (a.ruf || a.trumpf === 'wahl') btn(a.name, '', () => { wahlArt = art; sicher = null; renderKnoepfe(); renderHand(); masse(); }); else zug('w' + art, '', { type: 'spiel', art }, a.name); }
    } else {
      const a = R.ARTEN[wahlArt]; text = a.ruf ? 'Welche Sau rufst du?' : 'Welche Farbe wird Trumpf?';
      for (const f of a.ruf ? R.rufbar(g.hand) : R.soloFarben(g.hand, wahlArt)) mitFarbe(zug('f' + f, 'mitbild', { type: 'spiel', art: wahlArt, farbe: f }, R.FARBNAME[f]), f);
      btn('Zurück', 'quiet', () => { wahlArt = null; sicher = null; renderKnoepfe(); renderHand(); masse(); });
    }
  } else if (g.phase === 'zusammen') text = 'Alle sagen „Weiter“. Es wird neu gegeben.';
  else if (g.phase === 'pause') text = g.darfRetour ? `${nm(g.kontra)} gibt Kontra. Antwortest du mit Retour?` : g.darfKontra ? 'Willst du Kontra geben?' : g.kontra != null ? `${ichOder(g.kontra)} ${g.kontra === me ? 'gibst' : 'gibt'} Kontra. Kommt Retour?` : 'Kurze Pause, falls jemand Kontra gibt.';
  else if (g.phase === 'spiel') {
    const erste = g.stich[0] && R.gruppe(g.stich[0].karte, sp), muss = erste && g.hand.some((c) => R.gruppe(c, sp) === erste);
    text = !mine ? `${nm(g.turn)} ist dran.` : gehoben ? 'Noch einmal tippen zum Spielen.' : !erste ? 'Du bist dran und spielst aus.' : !muss ? 'Du bist dran. Du darfst alles legen.' : erste === 'T' ? 'Du bist dran. Trumpf ist angespielt.' : `Du bist dran. ${R.FARBNAME[erste]} ist angespielt.`;
  } else if (g.phase === 'stichende') text = g.gewinner === me ? 'Dein Stich!' : `${nm(g.gewinner)} macht den Stich.`;
  if (!state.players[me].standin) {
    if (g.darfKontra) zug('ko', 'kontra', { type: 'kontra' }, 'Kontra');
    if (g.darfRetour) { zug('re', 'kontra', { type: 'retour' }, 'Retour'); if (g.phase === 'pause') btn('Nein', '', () => act({ type: 'passt' })); }
  }
  if (state.idle.length && !state.idle.includes(me)) { box.replaceChildren(); box.className = 'knoepfe3'; btn(`Bot für ${liste(state.idle.map((i) => nm(i)))}`, 'stups', () => send({ type: 'takeOver' })); }
  $('status').textContent = text; $('status').classList.toggle('mine', mine && ['ansage', 'wahl', 'spiel'].includes(g.phase));
  renderLehre();
}

/** Zweite Zeile: der Hinweis für den Partner (nur bei ihm) und mit Lernhilfe, warum der Stich an wen ging. */
function renderLehre() {
  const g = state.game, sp = g.spiel, x = $('lehre'); let t = '';
  const letzter = g.letzter && g.letzter.stich.map((s) => s.karte);
  if (g.phase === 'stichende' && lernen) t = R.warum(g.stich.map((s) => s.karte), sp);
  else if (spieltGerade(g) && g.ichPartner && g.partner == null) {
    const vier = g.hand.filter((c) => R.gruppe(c, sp) === sp.sau[0]).length >= 4;
    t = `Du hast die gerufene Sau und gehörst zu ${nm(g.spieler)}. Das weißt nur du.${lernen && ichDran() && !g.stich.length && !g.gesucht && vier ? ' Davonlaufen ist möglich.' : ''}`;
  } else if (lernen && spieltGerade(g) && letzter) t = `Letzter Stich an ${g.letzter.seat === state.seat ? 'dich' : nm(g.letzter.seat)}: ${R.warum(letzter, sp)}`;
  else if (lernen && g.phase === 'wahl' && ichDran() && !wahlArt && !g.wahl.includes('sauspiel') && g.mindest <= 1) t = 'Ein Sauspiel geht nicht, weil du keine Sau rufen kannst.';
  else if (lernen && g.phase === 'spiel' && ichDran() && !letzter) t = 'Die Karten mit goldenem Rand sind Trumpf.';
  x.hidden = !t && !(lernen && spieltGerade(g)); lernText(x, t);
}

/* ---------- Hand: sortiert passend zum Spiel ---------- */
const sortSpiel = (g) => g.spiel || (wahlArt && wahlArt !== 'solo' && wahlArt !== 'solotout' ? { art: wahlArt } : { art: 'sauspiel' });
function renderHand(events = []) {
  const g = state.game, box = $('hand3'), n = g.hand.length, sp = sortSpiel(g);
  box.classList.toggle('deal', events.some((e) => e.t === 'austeilen'));
  box.replaceChildren();
  const W = box.clientWidth, H = innerHeight, quer = H < 520, breit = innerWidth >= 900 && !quer;
  let cw = Math.min(breit ? 128 : 104, H * (quer ? 0.24 : breit ? 0.125 : 0.112));
  cw = Math.min(cw, W / (1 + 0.36 * 7)); // so groß wie bei acht Karten, damit nichts springt
  box.style.minHeight = `${cw * HOCH + 8}px`;
  if (!n) return;
  const schritt = Math.min(cw + 6, n > 1 ? (W - cw) / (n - 1) : cw), row = el('div', 'hreihe');
  const liegt = g.stich.map((x) => x.karte), dran = g.phase === 'spiel' && ichDran() && !state.players[state.seat].standin;
  R.sortieren(g.hand, sp).forEach((c, i) => {
    const b = el('button', 'hk'), tr = R.istTrumpf(c, sp); b.style.width = `${cw}px`; if (i) b.style.marginLeft = `${schritt - cw}px`;
    b.innerHTML = Cards.svg(c); b.dataset.c = c; b.setAttribute('aria-label', R.name(c) + (g.spiel && tr ? ', Trumpf' : ''));
    b.classList.toggle('trumpf', tr && lernen && !!(g.spiel || wahlArt)); b.classList.toggle('hoch', gehoben === c);
    const nein = dran ? R.verbot(c, g.hand, liegt, sp, g.gesucht) : null;
    if (!dran) b.disabled = true;
    else if (nein) { b.classList.add('nein'); b.setAttribute('aria-disabled', 'true'); b.onclick = () => { gehoben = null; renderHand(); toast(nein, 3200); }; }
    else { b.classList.add('geht'); b.onclick = () => { if (safeTap && gehoben !== c) { gehoben = c; renderHand(); renderKnoepfe(); } else { gehoben = null; act({ type: 'karte', karte: c }); } }; }
    row.append(b);
  });
  box.append(row);
}
let groesse; addEventListener('resize', () => { clearTimeout(groesse); groesse = setTimeout(() => { if (state && state.game && !pumping) { renderHand(); renderMitte(); masse(); } }, 80); });

/** Passt den Stich an die Höhe an, die zwischen Leiste oben und Hand übrig ist. */
function masse() {
  const f = $('feld'), H = f.clientHeight, W = f.clientWidth, st = getComputedStyle($('tisch')), breit = innerWidth >= 900 && innerHeight >= 560;
  const fw = parseFloat(st.getPropertyValue('--fw')), sitz = parseFloat(st.getPropertyValue('--sitz'));
  const eng = H < 330 && !breit; f.classList.toggle('eng', eng); // wenig Platz: Wer gegenübersitzt, rückt neben den Stich
  const oben = eng ? 4 : fw * 1.333 + (breit ? 76 : H > 400 ? 66 : 50), frei = H - oben - 6;
  const kw = Math.max(34, Math.min(breit ? 124 : 96, (W - 2 * sitz - 10) / (eng ? 2.72 : 2.6), frei / 2.9));
  $('mitte').style.cssText = `--kw:${kw}px;top:${oben + frei / 2}px`;
  $('mitte').querySelectorAll('.leg').forEach((d, j) => { const v = versatz(state.game.stich[j].seat); d.style.transform = `translate(calc(-50% + ${v.x}px),calc(-50% + ${v.y}px))`; });
}

/* ---------- Mitte: der Stich ---------- */
const kw = () => parseFloat($('mitte').style.getPropertyValue('--kw')) || 60;
function versatz(seat, s = state) { const [, [x, y]] = platzVon(seat, s), w = kw(); return { x: x * w, y: y * w }; }
function renderMitte() {
  const g = state.game;
  $('mitte').replaceChildren(...g.stich.map(({ seat, karte }) => {
    const d = el('div', 'leg'), v = versatz(seat); d.innerHTML = Cards.svg(karte); d.dataset.c = karte;
    d.style.zIndex = [9, 5, 2, 6][(seat - state.seat + 4) % 4]; // die Ecke links oben bleibt bei jeder Karte frei
    d.style.transform = `translate(calc(-50% + ${v.x}px),calc(-50% + ${v.y}px))`;
    d.setAttribute('role', 'img'); d.setAttribute('aria-label', `${nm(seat)}: ${R.name(karte)}`);
    if (g.gewinner === seat) d.classList.add('sieg');
    return d;
  }));
}

/** Der letzte Stich zum Nachschauen, solange das Spiel läuft. */
function renderLetzter() {
  const g = state.game, l = spieltGerade(g) ? g.letzter : null;
  Letzter.zeig(document.querySelector('.tools2'), 'tool', l && l.stich.map((x) => ({ html: Cards.svg(x.karte), name: ichOder(x.seat), sieg: x.seat === l.seat })), l && `${l.seat === state.seat ? 'Du hast' : `${nm(l.seat)} hat`} ihn gemacht.${lernen ? ` ${R.warum(l.stich.map((x) => x.karte), g.spiel)}` : ''}`);
}

/* ---------- Abrechnung und Verlauf ---------- */
function zeile(tag, werte, cls) { const tr = el('tr', cls); werte.forEach((w, i) => { const td = el(i ? tag : 'th', i ? '' : 'name'); if (w instanceof Node) td.append(w); else td.textContent = w; tr.append(td); }); return tr; }
/** „Du und Toni“, dazu passend gebeugtes Verb: verb(['gewinnt', 'gewinnst', 'gewinnen', 'gewinnt']) = er, du, sie, ihr */
function werTut(seats, [er, du, sie, ihr]) { const ich = seats.includes(state.seat), l = [...(ich ? [state.seat] : []), ...seats.filter((i) => i !== state.seat)].map((i) => ichOder(i)); return `${liste(l)} ${seats.length > 1 ? (ich ? ihr : sie) : ich ? du : er}`; }

function erklaerung(g) {
  const e = g.ergebnis, sp = g.spiel, S = [];
  if (sp.art === 'ramsch') {
    if (e.durchmarsch != null) S.push(`Durchmarsch! ${werTut([e.durchmarsch], ['hat', 'hast'])} alle acht Stiche gemacht und bekommt von jedem 7 Punkte.`.replace(/^(Durchmarsch! Du .*) bekommt/, '$1 bekommst'));
    else if (e.verlierer == null) S.push('Mehrere haben genau gleich viele Augen, Stiche und Trümpfe. Niemand zahlt.');
    else {
      S.push(`${werTut([e.verlierer], ['hat', 'hast'])} mit ${e.augen[e.verlierer]} die meisten Augen und verlier${e.verlierer === state.seat ? 'st' : 't'}.`);
      if (e.grund !== 'augen') S.push(`Bei den Augen war es gleich. Entschieden ${{ stiche: 'haben die Zahl der Stiche', truempfe: 'haben die Trümpfe in den Stichen', hoechster: 'hat der höchste Trumpf in den Stichen' }[e.grund]}.`);
      if (e.jungfrau.length) S.push(`${liste(e.jungfrau.map((i) => ichOder(i)))} ohne Stich: Das verdoppelt.`);
    }
    return S;
  }
  if (sp.art === 'sie') return [`Alle vier Ober und alle vier Unter auf einer Hand. Das ist sofort gewonnen.`];
  const tout = R.ARTEN[sp.art].tout, sieger = e.gewonnen ? e.seiteS : e.seiteG;
  if (tout) S.push(e.gewonnen ? `${werTut(e.seiteS, ['hat', 'hast'])} alle acht Stiche gemacht.` : `Für den Tout waren alle acht Stiche nötig, es wurden ${g.ergebnis.stiche[g.spieler]}.`);
  else S.push(`${werTut(sieger, ['gewinnt', 'gewinnst', 'gewinnen', 'gewinnt'])} mit ${e.gewonnen ? e.augenS : e.augenG} zu ${e.gewonnen ? e.augenG : e.augenS} Augen.${e.gewonnen ? '' : e.augenG === 60 ? ' Der Gegenseite reichen genau 60.' : ''}`);
  if (e.schwarz) S.push('Die Verlierer haben keinen einzigen Stich. Das ist Schwarz.');
  if (e.schneider) S.push(`Die Verlierer kommen nur auf ${e.gewonnen ? e.augenG : e.augenS} Augen. Das ist Schneider.`);
  if (e.lauf) { const wer = e.laufSeite === 'S' ? e.seiteS : e.seiteG; S.push(`${e.lauf} Laufende: ${werTut(wer, ['hatte', 'hattest', 'hatten', 'hattet'])} die höchsten Trümpfe von ${R.name(R.truempfe(sp)[0])} bis ${R.name(R.truempfe(sp)[e.lauf - 1])}. Sie zählen für die Gewinner.`); }
  return S;
}
function renderRunde() {
  const g = state.game, d = $('dlg-runde');
  if (!['spielende', 'gameOver'].includes(g.phase)) { if (d.open) d.close(); return; }
  const over = g.phase === 'gameOver', e = g.ergebnis, sp = g.spiel, oben = d.open ? d.scrollTop : 0, me = state.seat, p = e.punkte[me], kopf = el('div');
  if (over) {
    const f = el('div', 'sieger2 reihig'); f.append(...g.sieger.map((i) => Figuren.bild(state.players[i].avatar))); kopf.append(f);
    kopf.append(el('h2', '', g.sieger.length > 1 ? 'Geteilter Sieg!' : g.sieger[0] === me ? 'Du hast gewonnen!' : `${nm(g.sieger[0])} gewinnt`));
  } else kopf.append(el('h2', '', p > 0 ? 'Gewonnen!' : p < 0 ? 'Verloren' : 'Unentschieden'), el('h3', '', `${sp.art === 'ramsch' ? 'Ramsch' : `${ichOder(g.spieler)}: ${R.spielName(sp)}`}`));
  const grund = el('div'); if (over) grund.append(el('h3', 'letztes', `Letztes Spiel: ${sp.art === 'ramsch' ? 'Ramsch' : `${ichOder(g.spieler)}, ${R.spielName(sp)}`}`));
  for (const t of erklaerung(g)) grund.append(lernText(el('p', 'grund'), t));
  // Schritt für Schritt
  const rech = el('ul', 'rechnung');
  for (const [t, x] of e.schritte) { const li = el('li'); li.append(lernText(el('span'), t), el('b', '', x)); rech.append(li); }
  const su = el('li', 'summe'); su.append(el('span', '', e.betrag ? 'Betrag' : 'Niemand zahlt'), el('b', '', String(e.betrag))); rech.append(su);
  const allein = R.ARTEN[sp.art].allein, n = e.betrag === 1 ? '1 Punkt' : `${e.betrag} Punkte`;
  const wer = !e.betrag ? '' : sp.art === 'ramsch' ? (e.durchmarsch != null ? '' : `${werTut([e.verlierer], ['zahlt', 'zahlst'])} jedem ${n}.`)
    : allein ? (e.gewonnen ? `${werTut([g.spieler], ['bekommt', 'bekommst'])} von jedem der drei ${n}.` : `${werTut([g.spieler], ['zahlt', 'zahlst'])} jedem der drei ${n}.`) : `Jeder Verlierer zahlt einem Gewinner ${n}.`;
  const t = el('table', 'wertung'), h = el('thead'), b = el('tbody');
  h.append(zeile('th', ['Name', 'Augen', 'Punkte', 'Gesamt']));
  for (const i of state.players.map((_, k) => k).sort((x, y) => g.stand[y] - g.stand[x])) b.append(zeile('td', [ichOder(i), sp.art === 'sie' ? '–' : e.augen[i], mitVorzeichen(e.punkte[i]), el('b', '', minus(g.stand[i]))], `${e.punkte[i] > 0 ? 'gut' : e.punkte[i] < 0 ? 'schlecht' : ''}${i === me ? ' mein' : ''}`));
  t.append(h, b);
  const bl = el('details', 'blaetter4'); bl.append(el('summary', '', 'Alle Blätter anschauen'));
  e.haende.forEach((k, i) => { const z = el('div', 'blatt4'), r = el('div', 'kk'); r.innerHTML = R.sortieren(k, sp).map((c) => Cards.svg(c)).join(''); z.append(el('span', '', ichOder(i)), r); bl.append(z); });
  bl.open = !!(d.querySelector('.blaetter4') || {}).open;
  const row = el('div', 'btns'), kn = (x, c, fn) => { const q = el('button', 'btn ' + c, x); q.onclick = fn; row.append(q); return q; };
  const erkl = [grund, rech, ...(wer ? [el('p', 'zahlt', wer)] : [])];
  d.replaceChildren(kopf, ...(over ? [t, ...erkl] : [...erkl, t]), bl); // am Schluss der Partie steht der Endstand oben
  if (over && state.abend) { const punkte = el('div'); t.after(punkte); Abend.ende(state, punkte, kn, send, lock); kn('Verlauf', '', openVerlauf); }
  else if (over) {
    const yes = state.votes.includes(me), fehlt = state.players.filter((q, i) => !q.bot && !q.standin && !state.votes.includes(i)).map((q) => q.name);
    kn(yes ? `Warte auf ${liste(fehlt)}` : 'Revanche', 'primary', () => { lock(); send({ type: 'rematch' }); }).disabled = yes;
    if (!yes && state.votes.length) d.append(el('p', 'tally', `${liste(state.votes.map((i) => nm(i)))} ${state.votes.length > 1 ? 'wollen' : 'will'} eine Revanche.`));
    kn('Verlauf', '', openVerlauf);
    kn('Zurück zum Tisch', '', () => { lock(); send({ type: 'toLobby' }); });
  } else if (state.players[me].standin) kn('Selber weiterspielen', 'primary', () => send({ type: 'back' }));
  else {
    const done = g.ready.includes(me), rest = state.players.map((_, i) => i).filter((i) => !g.ready.includes(i) && !state.players[i].bot && !state.players[i].standin);
    kn(!done ? 'Nächstes Spiel' : !rest.length ? 'Gleich geht es weiter' : `Warte auf ${liste(rest.map((i) => nm(i)))}`, 'primary', () => act({ type: 'ready' })).disabled = done;
    if (!g.spieleGesamt && state.host) kn('Partie beenden', '', () => { lock(); send({ type: 'schluss' }); });
  }
  d.append(row);
  if (!d.open) d.showModal();
  d.scrollTop = oben;
}
function openVerlauf() {
  const g = state.game, t = el('table', 'vtab skv'), h = el('thead'), b = el('tbody'), sum = [0, 0, 0, 0];
  h.append(zeile('th', ['Spiel', ...state.players.map((p) => p.name)]));
  g.verlauf.forEach((v, r) => {
    const kopf = el('div'); kopf.append(el('b', '', `${r + 1}.`), el('small', '', v.name.replace(/ auf die (.*)-Sau/, ' $1')));
    b.append(zeile('td', [kopf, ...v.punkte.map((p, i) => { sum[i] += p; const c = el('div', p > 0 ? 'gut' : p < 0 ? 'schlecht' : ''); c.append(el('b', '', minus(sum[i])), el('small', '', `${mitVorzeichen(p)}${v.spieler === i ? ' ★' : ''}`)); return c; })]));
  });
  t.append(h, b);
  $('verlauf').replaceChildren(...(g.verlauf.length ? [t, el('p', 'small', 'Oben der Gesamtstand, darunter die Punkte aus dem Spiel. Der Stern zeigt, wer gespielt hat.')] : [el('p', '', 'Nach dem ersten Spiel steht hier der Verlauf.')]));
  if ($('dlg-menu').open) $('dlg-menu').close();
  $('dlg-verlauf').showModal(); $('dlg-verlauf').scrollTop = $('dlg-verlauf').scrollHeight;
}
$('btn-verlauf').onclick = openVerlauf;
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
  $('btn-lern').textContent = lernen ? 'Lernhilfe ausschalten' : 'Lernhilfe einschalten';
  $('btn-emute').textContent = emoteMute ? 'Emotes wieder anzeigen' : 'Emotes stummschalten';
}
$('btn-menu').onclick = () => { closeEmotes(); renderMenu(); $('dlg-menu').showModal(); };
$('vol').oninput = () => { Klang.vol = $('vol').value / 100; $('btn-mute').textContent = 'Ton aus'; };
$('vol').onchange = () => Klang.play('karte');
$('btn-mute').onclick = () => { Klang.mute = !Klang.mute; renderMenu(); Klang.play('karte'); };
$('btn-safe').onclick = () => { safeTap = !safeTap; sicher = null; store.set('localStorage', 'watten-vertippschutz', safeTap || null); renderMenu(); if (state && state.game) renderAll(); };
$('btn-emute').onclick = () => { emoteMute = !emoteMute; store.set('localStorage', 'watten-emotes-stumm', emoteMute || null); renderMenu(); };
$('btn-stats').onclick = $('btn-lobby-stats').onclick = () => send({ type: 'stats', spiel: 'schafkopf' });
function showStats(m) {
  const d = $('dlg-stats');
  d.replaceChildren(el('h2', '', 'Statistik'));
  for (const p of m.list) {
    const w = el('section', 'zahlen'), dl = el('dl');
    for (const [t, x] of [['Spiele', p.spiele], ['Siege', p.siege], ['Punkte', minus(p.punkte)], ['Sauspiele gewonnen', p.sauspiele], ['Wenze und Geier gewonnen', p.wenze], ['Soli gewonnen', p.soli], ['Schneider', p.schneider], ['Höchster Gewinn', p.gewinn == null ? '–' : p.gewinn]]) { const c = el('div'); c.append(el('dt', '', t), el('dd', '', x)); dl.append(c); }
    w.append(el('h3', '', p.name), dl); d.append(w);
  }
  if (m.gaeste.length) d.append(el('p', 'small', `Ohne Statistik, weil als Gast dabei: ${m.gaeste.join(', ')}.`));
  if (!m.konto) d.append(el('p', 'small', 'Leg auf der Startseite Name und PIN fest, dann zählt auch deine.'));
  d.append(el('p', 'small', m.durable ? 'Zählt nur Schafkopf. Wird dauerhaft gespeichert.' : 'Auf diesem kostenlosen Server geht die Statistik bei jedem Neustart verloren.'));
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
const figur = (seat) => mid(rect(sitze[seat].fig));
const gross = (html, wort, text, cls = '') => `<div class="gross sk ${cls}">${html}<b>${esc(wort)}</b>${text ? `<span>${esc(text)}</span>` : ''}</div>`;

async function animate(e, next) {
  const me = next.seat;
  switch (e.t) {
    case 'austeilen': {
      gehoben = sicher = wahlArt = null; for (const d of ['dlg-runde', 'dlg-verlauf']) if ($(d).open) $(d).close();
      const g = next.game, leer = { phase: 'austeilen', turn: null, hand: [], stich: [], stiche: [0, 0, 0, 0], gesagt: [null, null, null, null], spiel: null, spieler: null, partner: null, ichPartner: false, fuehrt: null, duell: null, kontra: null, darfKontra: false, darfRetour: false, letzter: null, gewinner: null, optionen: null, stand: state && state.game ? state.game.stand : g.stand };
      if (g.nr === 1 && !g.verlauf.length) leer.stand = [0, 0, 0, 0];
      state = { ...next, idle: [], game: { ...g, ...leer } };
      show('tisch'); renderAll(); $('status').textContent = `${ichOder(e.geber)} ${e.geber === me ? 'gibst' : 'gibt'}.`;
      Klang.play('mischen');
      if (!calm.matches) {
        const w = 46, c = mid(rect($('mitte')));
        await wait(200);
        for (let i = 0; i < 8; i++) setTimeout(() => Klang.play('geben'), i * 130);
        // zweimal vier Karten, links vom Geber beginnend
        await Promise.all([0, 1].flatMap((runde) => [1, 2, 3, 4].map((k) => (e.geber + k) % 4).flatMap((s, i) => { const z = s === me ? mid(rect($('hand3'))) : figur(s); return [0, 1, 2, 3].map((j) => move(flyer(Cards.back, w), c, { x: z.x + (j - 1.5) * 14, y: z.y }, w, 320, { delay: (runde * 4 + i) * 130 + j * 18, s1: s === me ? 1 : 0.5, fade: true })); })));
      }
      break;
    }
    case 'sie': moment(gross([0, 4].map((i) => `<div class="reihe">${R.sortieren(e.karten, { art: 'sie' }).slice(i, i + 4).map((c) => Cards.svg(c)).join('')}</div>`).join(''), 'Sie!', `${nm(e.seat, next)} hat alle Ober und Unter`, 'lang'), 2500); await wait(2450); break;
    case 'ansage': {
      const t = { weiter: 'Weiter', spiele: 'Ich spiele!', hoeher: `Ich hätte ${EIN[e.art]}`, halten: 'Ich spiel selber!', abgeben: 'Dann spiel du' }[e.was];
      if (e.seat !== me) blase(e.seat, t, 1900);
      Klang.play(e.was === 'weiter' ? 'klopfen' : 'bieten'); await wait(450); break;
    }
    case 'zusammen': toast('Alle sagen „Weiter“, es wird neu gegeben.', 2300); break;
    case 'spiel': {
      state = { ...next, game: { ...next.game, stich: [], hand: state.game.hand, phase: 'austeilen', turn: null, darfKontra: false } }; renderInfo(); renderSitze();
      const sp = e.spiel, f = sp.sau || (sp.farbe || 'E') + R.ARTEN[sp.art].herren[0];
      moment(gross(Cards.svg(f), R.ARTEN[sp.art].name, sp.art === 'ramsch' ? 'Jeder spielt für sich' : `${e.seat === me ? 'Du spielst' : `${nm(e.seat, next)} spielt`}${sp.sau ? ` auf die ${R.name(sp.sau)}` : sp.farbe ? `, ${R.FARBNAME[sp.farbe]} ist Trumpf` : ''}`), 1700);
      await wait(1450); break;
    }
    case 'kontra': case 'retour': {
      const t = e.t === 'kontra' ? 'Kontra!' : 'Retour!'; blase(e.seat, t, 2000);
      moment(gross('', t, `von ${e.seat === me ? 'dir' : nm(e.seat, next)}, zählt jetzt ${e.t === 'kontra' ? 'doppelt' : 'vierfach'}`), 1300); await wait(850); break;
    }
    case 'karte': {
      const w = kw(), m = mid(rect($('mitte'))), v = versatz(e.seat, next), ziel = { x: m.x + v.x, y: m.y + v.y };
      const b = e.seat === me && $('hand3').querySelector(`[data-c="${e.karte}"]`), von = b ? mid(rect(b)) : figur(e.seat);
      if (b) b.style.visibility = 'hidden';
      await move(flyer(Cards.svg(e.karte), w), von, ziel, w, 300, { s0: b ? rect(b).width / w : 0.5, r0: b ? 0 : -8 });
      Klang.play('karte');
      break;
    }
    case 'sau': toast(e.seat === me ? `Jetzt wissen alle, dass du zu ${nm(next.game.spieler, next)} gehörst.` : `Die gerufene Sau! ${nm(e.seat, next)} ist der Partner des Spielers.`, 2300); Klang.play('treffer'); break;
    case 'abraeumen': {
      if (calm.matches) break;
      const w = kw(), z = figur(e.seat), k = [...$('mitte').children], orte = k.map((x) => mid(rect(x)));
      Klang.play('stich');
      k.forEach((x) => { x.style.visibility = 'hidden'; });
      await Promise.all(k.map((x, i) => move(flyer(x.innerHTML, w), orte[i], z, w, 300, { s1: 0.3, fade: true })));
      $('mitte').replaceChildren();
      break;
    }
    case 'ergebnis': Klang.play(e.punkte[me] > 0 ? 'treffer' : 'punkte'); await wait(300); break;
  }
}
