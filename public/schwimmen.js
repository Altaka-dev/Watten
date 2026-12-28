'use strict';
/*
 * Oberfläche für Schwimmen. Alle Regeln und Karten verwaltet der Server; hier wird nur angezeigt.
 * Verbindung, Konto, Avatare, Emotes und Hinweise arbeiten wie in app.js (Watten).
 */
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const R = SREGELN;

['HK', 'HA', 'HO'].forEach((c, i) => { const d = el('div'); d.innerHTML = Cards.svg(c); d.style.transform = `rotate(${(i - 1) * 15}deg)`; $('fan').append(d); });

/* ---------- Speicher ---------- */
const store = {
  get(area, k) { try { return JSON.parse(window[area].getItem(k)); } catch { return null; } },
  set(area, k, v) { try { v == null ? window[area].removeItem(k) : window[area].setItem(k, JSON.stringify(v)); } catch { /* privat */ } },
};
let session = store.get('sessionStorage', 'schwimmen');     // dieser Tab
const saved = store.get('localStorage', 'schwimmen');       // dieses Gerät
const wattenName = (store.get('localStorage', 'watten') || {}).name;
let konto = store.get('localStorage', 'watten-konto');       // { name, key }, gilt für beide Spiele
function remember(s) { session = s; store.set('sessionStorage', 'schwimmen', s); store.set('localStorage', 'schwimmen', s); }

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
    if (session && !outbox.some((m) => ['create', 'join', 'resume'].includes(m.type))) outbox.unshift({ type: 'resume', spiel: 'schwimmen', code: session.code, token: session.token });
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
const act = (action) => { wahl = null; sicher = null; lock(); send({ type: 'act', action }); };
function lock() { document.querySelectorAll('#knoepfe button,#hand2 button,#mitte button,#dlg-runde button').forEach((b) => { b.disabled = true; }); }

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
    case 'replaced': wanted = false; ws = null; session = null; store.set('sessionStorage', 'schwimmen', null); goHome('Du spielst jetzt in einem anderen Fenster weiter.', true); break;
  }
}

/* ---------- Bildschirme ---------- */
function show(id) { document.body.classList.toggle('playing', id === 'spiel'); for (const s of ['home', 'lobby', 'spiel']) $(s).hidden = s !== id; }
function homeMsg(t) { $('home-msg').textContent = t || ''; }
function closeDialogs() { for (const d of document.querySelectorAll('dialog[open]')) d.close(); }
function goHome(msg, keepSaved) {
  if (session && !keepSaved) store.set('localStorage', 'schwimmen', null);
  session = null; store.set('sessionStorage', 'schwimmen', null);
  state = null; queue.length = 0; $('btn-resume').hidden = true; $('offline').hidden = true;
  document.title = 'Schwimmen'; show('home'); homeMsg(msg);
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
  connect({ type: join ? 'join' : 'create', spiel: 'schwimmen', name, avatar, ...(join ? { code } : {}) });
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
$('btn-meine').onclick = async () => { try { const m = await frage({ type: 'stats', spiel: 'schwimmen' }); $('dlg-konto').close(); showStats(m); } catch (e) { toast(e.message, 3000); } };
document.querySelectorAll('dialog .zu').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
renderKonto();


$('btn-resume').onclick = () => { homeMsg('Verbinde …'); session = saved; connect({ type: 'resume', spiel: 'schwimmen', code: saved.code, token: saved.token }); };
if (session) connect();
else if (saved && saved.token && (!urlCode || urlCode === saved.code)) { $('btn-resume').hidden = false; $('btn-resume').textContent = `Am Tisch ${saved.code} weiterspielen`; }

$('btn-copy').onclick = async () => {
  const link = `${location.origin}/schwimmen?tisch=${state.code}`;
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
  store.set('sessionStorage', 'schwimmen', null); location.href = location.pathname;
};
function openRules() { regelText(state.game ? state.game.rules : state.rules); $('dlg-rules').showModal(); $('dlg-rules').scrollTop = 0; }
$('btn-rules').onclick = () => { $('dlg-menu').close(); openRules(); };
$('btn-lobby-rules').onclick = openRules;
$('btn-regeln').onclick = () => { renderRegeln(); $('dlg-regeln').showModal(); $('dlg-regeln').scrollTop = 0; };
$('dlg-runde').addEventListener('cancel', (e) => e.preventDefault());
$('dlg-claim').addEventListener('cancel', (e) => e.preventDefault());

/* ---------- Regeln: Auswahl und Erklärung ---------- */
const anders = (r) => R.SCHALTER.filter((s) => r[s.id] !== s.werte[0][0]);
const regelKurz = (r) => [`${r.leben} Leben`, r.klopfen === 'danach' && 'Klopfen auch nach dem Zug', r.ersteRunde && 'Klopfen schon in der ersten Runde', !r.feuer && 'ohne Feuer', r.gleich === 'farbe' && 'bei Gleichstand entscheidet die Farbe'].filter(Boolean).join(', ');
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
    ['Ziel', 'Sammle möglichst viele Punkte in einer einzigen Farbe. Wer beim Aufdecken die schlechteste Hand hat, verliert ein Leben. Wer am Ende übrig bleibt, gewinnt.'],
    ['Punkte', 'Sau 11, König, Ober, Unter und Zehner je 10, Neuner, Achter und Siebener nach ihrer Zahl. Es zählt nur deine beste Farbe. Drei gleiche Karten, zum Beispiel drei Ober, zählen 30,5.'],
    ['Austeilen', 'Jeder bekommt drei Karten, der Geber zwei Päckchen. Er schaut nur das erste an und behält es oder nimmt blind das andere. Das übrige liegt offen in der Mitte. Links vom Geber geht es los, und nach jedem Austeilen gibt der Nächste.'],
    ['Dein Zug', 'Du machst genau eins: eine Karte mit der Mitte tauschen, alle drei tauschen, schieben oder klopfen. Zwei Karten tauschen ist verboten. Zum Tauschen tippst du auf deine Karte und dann auf die in der Mitte.'],
    ['Schieben', 'Schieben darfst du nur einmal pro Austeilen, danach musst du tauschen oder klopfen. Schieben alle direkt nacheinander, kommen drei neue Karten in die Mitte.'],
    ['Klopfen', `${r.klopfen === 'danach' ? 'Du kannst anstelle eines Zuges klopfen oder gleich nachdem du getauscht oder geschoben hast.' : 'Klopfen ist ein eigener Zug, du tauschst und schiebst dabei nicht.'} Danach hat jeder andere noch genau einen Zug, dann wird aufgedeckt. Eine neue Mitte gibt es danach nicht mehr. ${r.ersteRunde ? 'Klopfen darfst du schon in der ersten Runde.' : 'In der ersten Runde ist Klopfen verboten, bis jeder einmal dran war.'}`],
    ['Mitklopfen', 'Hat schon jemand geklopft, kannst du als letzten Zug auch klopfen. Dann musst du beim Aufdecken mindestens so viel haben wie der Erste, der geklopft hat. Hast du weniger, verlierst nur du ein Leben, und die schlechteste Hand kommt davon.'],
    ['31', 'Wer 31 hat, also Sau und zwei Zehnerwerte in einer Farbe, deckt sofort auf, auch direkt nach dem Austeilen. Die schlechteste Hand verliert ein Leben.'],
    ['Feuer', r.feuer ? 'Drei Säue sind Feuer. Es wird sofort aufgedeckt, und alle andern verlieren ein Leben.' : 'Ist ausgeschaltet. Drei Säue zählen 30,5 wie andere drei Gleiche.'],
    ['Gleichstand', r.gleich === 'farbe' ? 'Sind mehrere ganz unten gleich, verliert die niedrigere Farbe. Die Reihenfolge ist Eichel, Laub, Herz, Schell. Ist auch die Farbe gleich oder haben beide drei Gleiche, verlieren alle Betroffenen.' : 'Sind mehrere ganz unten gleich, verlieren alle Betroffenen ein Leben.'],
    ['Schwimmen', `Jeder startet mit ${r.leben} Leben. Ohne Leben schwimmst du und spielst weiter. Verlierst du dann noch einmal, bist du raus und schaust zu. Würden alle Übrigen gleichzeitig untergehen, zählt es nicht, und es wird neu ausgeteilt.`],
  ];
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
  const n = state.players.filter(Boolean).length;
  $('btn-bot').hidden = !state.host || n === R.MAX;
  $('btn-start').hidden = !state.host; $('btn-start').disabled = n < R.MIN; $('btn-start').textContent = n < R.MIN ? 'Spiel starten' : `Zu ${ZAHL[n]} starten`;
  $('lobby-msg').textContent = n < R.MIN ? 'Es fehlt noch jemand. Lad Freunde ein oder setz einen Bot dazu.' : state.host ? '' : 'Der Gastgeber startet das Spiel.';
}
const ZAHL = { 2: 'zweit', 3: 'dritt', 4: 'viert', 5: 'fünft', 6: 'sechst', 7: 'siebt', 8: 'acht' };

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
    if (!state || !state.game || !m.game || m.game.turn !== state.game.turn || neu) { wahl = null; sicher = null; }
    state = m;
    renderAll(m.events);
  }
  pumping = false;
}

/* ---------- Anzeige ---------- */
const nm = (seat, s = state) => (s.players[seat] ? s.players[seat].name : '?');
const liste = (n) => n.join(', ').replace(/, ([^,]+)$/, ' und $1');
const dabei = (g, i) => g.leben[i] >= 0;
// Plätze der andern auf dem Tisch, im Uhrzeigersinn ab links von mir. Werte von 0 bis 1.
const BOGEN = {
  1: [[0.5, 0]], 2: [[0.08, 0.12], [0.92, 0.12]], 3: [[0, 0.5], [0.5, 0], [1, 0.5]], 4: [[0, 0.62], [0.2, 0], [0.8, 0], [1, 0.62]],
  5: [[0, 0.62], [0.06, 0], [0.5, 0], [0.94, 0], [1, 0.62]], 6: [[0, 1], [0, 0.5], [0.22, 0], [0.78, 0], [1, 0.5], [1, 1]], 7: [[0, 1], [0, 0.5], [0.06, 0], [0.5, 0], [0.94, 0], [1, 0.5], [1, 1]],
};
const RING = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6.200" fill="none" stroke="#fff" stroke-width="5"/><circle cx="10" cy="10" r="6.200" fill="none" stroke="#d5322a" stroke-width="5" stroke-dasharray="4.870 4.870" stroke-dashoffset="2.400"/><circle cx="10" cy="10" r="8.900" fill="none" stroke="#3a120e" stroke-width=".8"/><circle cx="10" cy="10" r="3.600" fill="none" stroke="#3a120e" stroke-width=".8"/></svg>';
const WELLE = (farbe, hoch) => `<svg viewBox="0 0 400 ${hoch}" preserveAspectRatio="none" aria-hidden="true"><path d="M0 14 Q25 0 50 14 T100 14 T150 14 T200 14 T250 14 T300 14 T350 14 T400 14 V${hoch} H0Z" fill="${farbe}"/></svg>`;

let wahl = null;            // angetippte Karte: { wo: 'hand' | 'mitte', karte }
let sicher = null;          // Knopf, der beim Vertippschutz auf den zweiten Tipp wartet
let safeTap = !!store.get('localStorage', 'watten-vertippschutz');

function renderAll(events = []) {
  if (!state) return;
  if (Abend.zeig(state)) return; // Spieleabend: gleich geht es los
  renderClaims();
  if (!state.game) { document.title = 'Schwimmen'; if ($('dlg-runde').open) $('dlg-runde').close(); show('lobby'); renderLobby(); return; }
  show('spiel');
  renderSitze(); renderMitte(events); renderHand(events); renderKnoepfe(); renderRunde();
  document.title = state.game.turn === state.seat ? 'Du bist dran! Schwimmen' : 'Schwimmen';
}

/* Jeder Platz wird einmal aufgebaut und danach nur aktualisiert, damit die Figuren nicht zucken. */
let sitze = [], sitzKey = '';
function baueSitze() {
  const key = `${state.code}/${state.seat}/${state.players.map((p) => p.avatar).join()}`;
  if (key === sitzKey) return;
  sitzKey = key; $('gegner').replaceChildren();
  const n = state.players.length, bogen = BOGEN[n - 1];
  sitze = state.players.map((p, i) => {
    const ich = i === state.seat, box = ich ? $('ich') : el('div', 'sitz'), d = { box, fig: Figuren.make(p.avatar), leben: el('div', 'leben'), schild: el('div', 'schild'), notiz: el('div', 'notiz'), bubble: el('div', 'bubble'), flut: el('div', 'flut') };
    d.flut.innerHTML = WELLE('#2f93ba', 100); d.flut.hidden = true; d.fig.append(d.flut); d.bubble.hidden = true;
    box.replaceChildren(d.fig, d.leben, d.schild, d.notiz, d.bubble);
    if (!ich) { const [x, y] = bogen[(i - state.seat - 1 + n) % n]; box.style.setProperty('--x', x); box.style.setProperty('--y', y); $('gegner').append(box); }
    return d;
  });
  $('arena').style.setProperty('--my', n <= 2 ? '70%' : n >= 7 ? '66%' : '64%');
}
function renderSitze() {
  const g = state.game; baueSitze();
  state.players.forEach((p, i) => {
    const d = sitze[i], l = g.leben[i], dran = g.turn === i, noch = g.offen && g.offen.includes(i);
    d.box.className = `${i === state.seat ? 'ich' : 'sitz'}${dran ? ' dran' : ''}${p.online ? '' : ' weg'}${l < 0 ? ' raus' : ''}${(g.geklopft === i || g.mitgeklopft.includes(i)) && g.phase === 'zug' ? ' geklopft' : ''}`;
    d.schild.textContent = p.name;
    d.leben.innerHTML = l < 0 ? '<span class="aus">raus</span>' : l === 0 ? '<span class="nass">schwimmt</span>' : Array.from({ length: g.rules.leben }, (_, k) => (k < l ? RING : RING.replace('<svg', '<svg class="hin"'))).join('');
    d.leben.setAttribute('role', 'img'); d.leben.setAttribute('aria-label', l < 0 ? 'ausgeschieden' : l === 0 ? 'schwimmt' : `${l} Leben`);
    d.flut.hidden = l !== 0;
    const t = p.standin && l >= 0 ? 'Bot vertritt' : !p.online ? 'getrennt' : l < 0 ? '' : g.phase === 'zug' && g.geklopft === i ? 'geklopft' : g.phase === 'zug' && g.mitgeklopft.includes(i) ? 'klopft mit' : noch ? 'noch 1 Zug' : g.offen ? 'fertig'
      : dran ? (g.phase === 'geber' ? 'gibt' : 'am Zug') : g.phase === 'zug' && g.letzte[i] ? g.letzte[i].replace('tauscht eine Karte', 'tauscht 1').replace('tauscht alle drei', 'tauscht 3') : g.dealer === i ? 'Geber' : '';
    d.notiz.textContent = t; d.notiz.classList.toggle('noch', !!noch);
  });
  const k = $('klopf'); k.hidden = !(g.phase === 'zug' && g.geklopft != null);
  if (k.hidden) return;
  const ich = state.seat, rest = g.offen.map((i) => nm(i)), alle = g.offen.length === g.leben.filter((l) => l >= 0).length - 1;
  const wer = g.geklopft === ich ? 'Du hast' : `${nm(g.geklopft)} hat`;
  k.textContent = `${wer} geklopft. ${g.offen.includes(ich) ? 'Du hast noch einen Zug.' : alle ? 'Jeder andere hat noch einen Zug.' : rest.length > 2 ? `${rest.length} Spieler haben noch einen Zug.` : `${liste(rest)} ${rest.length > 1 ? 'haben' : 'hat'} noch einen Zug.`}`;
}

/** Karte antippen. Sind eine eigene und eine aus der Mitte gewählt, wird getauscht. */
function tippe(wo, karte) {
  sicher = null;
  if (wahl && wahl.wo !== wo) { const gib = wo === 'hand' ? karte : wahl.karte, nimm = wo === 'mitte' ? karte : wahl.karte; act({ type: 'tauschen', gib, nimm }); return; }
  wahl = wahl && wahl.karte === karte ? null : { wo, karte };
  renderMitte([]); renderHand([]); renderKnoepfe();
}
function karte(c, wo) {
  const b = el('button', 'karte'), an = wahl && wahl.karte === c;
  b.innerHTML = Cards.svg(c); b.dataset.c = c; b.setAttribute('aria-label', Cards.name(c));
  if (state.game.ziehen && !state.players[state.seat].standin) { b.classList.add('geht'); b.classList.toggle('an', !!an); b.setAttribute('aria-pressed', String(!!an)); b.onclick = () => tippe(wo, c); } else b.disabled = true;
  return b;
}
function renderMitte(events) {
  const g = state.game, box = $('mitte'), frisch = new Set(events.filter((e) => e.t === 'tausch').flatMap((e) => e.gibt)), dreh = events.some((e) => e.t === 'wahl');
  box.classList.toggle('ziel', !!wahl && wahl.wo === 'hand');
  if (g.verdeckt) { box.replaceChildren(...Array.from({ length: g.verdeckt }, () => { const d = el('div', 'karte'); d.innerHTML = Cards.back; return d; })); return; }
  box.replaceChildren(...g.mitte.map((c) => { const b = karte(c, 'mitte'); b.classList.toggle('neu', frisch.has(c)); b.classList.toggle('dreh', dreh); return b; }));
}
const ordne = (hand) => hand.slice().sort((a, b) => R.FARBEN.indexOf(a[0]) - R.FARBEN.indexOf(b[0]) || '789XUOKA'.indexOf(b[1]) - '789XUOKA'.indexOf(a[1]));
function renderHand(events) {
  const g = state.game, box = $('hand2'), p = $('punkte');
  box.classList.toggle('deal', events.some((e) => e.t === 'austeilen'));
  box.classList.toggle('ziel', !!wahl && wahl.wo === 'mitte');
  if (!g.hand.length) { box.replaceChildren(...(dabei(g, state.seat) ? [] : [el('p', 'zuschauer', 'Du bist untergegangen und schaust zu.')])); p.replaceChildren(); return; }
  const frisch = new Set(events.filter((e) => e.t === 'tausch' && e.seat === state.seat).flatMap((e) => e.nimmt));
  box.replaceChildren(...ordne(g.hand).map((c) => { const b = karte(c, 'hand'); b.classList.toggle('neu', frisch.has(c)); return b; }));
  const w = R.werten(g.hand, g.rules);
  p.replaceChildren(el('b', '', R.text(w)), el('span', '', w.farbe ? `Punkte in ${Cards.SUIT[w.farbe]}` : w.art === 'feuer' ? 'drei Säue' : 'drei Gleiche'));
}

function renderKnoepfe() {
  const g = state.game, me = state.seat, box = $('knoepfe'), mine = g.turn === me; let text = '';
  box.replaceChildren();
  const btn = (label, cls, fn, klein) => { const b = el('button', 'btn ' + cls, label); if (klein) b.append(el('small', '', klein)); b.onclick = fn; box.append(b); return b; };
  /** Mit Vertippschutz fragt der Knopf erst nach. */
  const zug = (label, cls, a, klein) => btn(sicher === a.type ? 'Sicher?' : label, cls + (sicher === a.type ? ' sicher' : ''), () => { if (safeTap && sicher !== a.type) { sicher = a.type; renderKnoepfe(); } else act(a); }, sicher === a.type ? label : klein);
  if (state.players[me].standin && dabei(g, me)) { text = 'Ein Bot spielt gerade für dich.'; btn('Selber weiterspielen', 'primary', () => send({ type: 'back' })); }
  else if (g.phase === 'geber') {
    if (mine) { text = 'Du gibst. Behältst du dieses Päckchen, oder nimmst du blind das andere?'; zug('Behalten', 'primary', { type: 'behalten' }); zug('Blind das andere', '', { type: 'anderes' }); } else text = `${nm(g.turn)} gibt und schaut das erste Päckchen an.`;
  } else if (g.phase === 'zug') {
    if (mine && g.nach) { text = 'Willst du noch klopfen?'; zug('Klopfen', 'primary', { type: 'klopfen' }); btn('Nicht klopfen', '', () => act({ type: 'fertig' })); }
    else {
      text = !mine ? `${nm(g.turn)} ist am Zug.` : wahl ? (wahl.wo === 'hand' ? 'Jetzt eine Karte aus der Mitte antippen.' : 'Jetzt die eigene Karte antippen, die du hergibst.')
        : g.geklopft != null ? `Dein letzter Zug: ${g.schieben ? 'tauschen, schieben' : 'tauschen'} oder auch klopfen.` : 'Du bist dran. Tipp auf eine deiner Karten und dann auf eine in der Mitte.';
      if (dabei(g, me)) {
        zug('Alle tauschen', '', { type: 'alle' }).disabled = !mine;
        const s = zug('Schieben', '', { type: 'schieben' }, g.geschobenSchon ? 'nur einmal' : ''); s.disabled = !mine && !g.geschobenSchon;
        if (g.geschobenSchon) { s.setAttribute('aria-disabled', 'true'); s.onclick = () => toast('Schieben geht nur einmal pro Austeilen.', 2400); }
        // Ausgegraut, aber antippbar: Dann steht da, warum es nicht geht
        const frueh = !g.rules.ersteRunde && g.ersteRunde, geht = mine && g.klopfen, mit = g.geklopft != null && g.offen.includes(me), k = zug(mit ? 'Auch klopfen' : 'Klopfen', '', { type: 'klopfen' }, mit ? 'mind. gleich viel' : frueh ? 'ab Runde 2' : '');
        if (!geht) { k.setAttribute('aria-disabled', 'true'); k.onclick = () => toast(g.geklopft === me || g.mitgeklopft.includes(me) ? 'Du hast schon geklopft.' : frueh ? 'Klopfen geht erst, wenn jeder einmal dran war.' : 'Du bist gerade nicht dran.', 2400); }
      }
    }
  } else text = g.phase === 'gameOver' ? '' : 'Aufgedeckt.';
  if (state.idle.length && !state.idle.includes(me)) { box.replaceChildren(); btn(`Bot für ${liste(state.idle.map((i) => nm(i)))}`, 'stups', () => send({ type: 'takeOver' })); }
  if (state.nurBots && state.host && !state.abend && g.phase !== 'gameOver') btn('Spiel beenden, zurück zum Tisch', '', () => { lock(); send({ type: 'toLobby' }); });
  $('status').textContent = text; $('status').classList.toggle('mine', mine);
}

/* ---------- Aufgedeckt: alle Hände, Punkte, verlorene Leben ---------- */
let gesehen = null; // Zuschauer dürfen das Ergebnis wegklicken
function renderRunde() {
  const g = state.game, d = $('dlg-runde'), e = g.ergebnis, key = `${state.code}/${g.runde}`;
  if (!['aufdecken', 'gameOver'].includes(g.phase) || (gesehen === key && g.phase !== 'gameOver')) { if (d.open) d.close(); return; }
  const over = g.phase === 'gameOver', wer = (s) => (s === state.seat ? 'Du' : nm(s)), hat = (s) => `${wer(s)} ${s === state.seat ? 'hast' : 'hat'}`;
  const kopf = el('div');
  if (over) { const f = el('div', 'sieger2'); f.append(Figuren.bild(state.players[g.sieger].avatar)); kopf.append(f); }
  kopf.append(el('h2', '', over ? (g.sieger === state.seat ? 'Du hast gewonnen!' : `${nm(g.sieger)} gewinnt`) : e.grund === 'feuer' ? 'Feuer!' : e.grund === '31' ? '31!' : 'Aufgedeckt'));
  const mehr = e.wiederholt ? 'Alle wären gleichzeitig untergegangen. Das zählt nicht, es wird neu ausgeteilt.'
    : e.grund === 'feuer' ? `${hat(e.feuer[0])} drei Säue. Alle andern verlieren ein Leben.` : e.grund === '31' ? `${e.einund.length > 1 ? `${liste(e.einund.map(wer))} haben` : hat(e.einund[0])} 31 Punkte.` : `${hat(e.geklopft)} geklopft.${e.mitgeklopft && e.mitgeklopft.length && !e.zuwenig.length ? ` ${liste(e.mitgeklopft.map(wer))} auch, und das hat gereicht.` : ''}`;
  const zu = !e.wiederholt && e.zuwenig || [], ichZu = zu.includes(state.seat);
  const strafe = !zu.length ? '' : zu.length > 1 ? ` ${liste(zu.map(wer))} haben mitgeklopft, aber weniger Punkte. Nur sie verlieren ein Leben.` : ` ${hat(zu[0])} mitgeklopft, aber weniger Punkte und ${ichZu ? 'verlierst' : 'verliert'} allein ein Leben.`;
  kopf.append(el('p', '', mehr + strafe));
  const ul = el('ul', `haende${e.haende.length > 5 ? ' viele' : ''}`), oben = d.open ? d.scrollTop : 0;
  for (const h of e.haende.slice().sort((a, b) => b.wert.punkte - a.wert.punkte)) {
    const verliert = e.verlierer.includes(h.seat), li = el('li', verliert ? 'unten1' : h.seat === g.sieger ? 'oben' : ''), n = el('div'), k = el('div', 'kk'), l = g.leben[h.seat];
    n.append(el('strong', '', wer(h.seat)), el('small', '', e.raus.includes(h.seat) ? 'geht unter' : verliert ? (l === 0 ? 'schwimmt jetzt' : `1 Leben weg, noch ${l}`) : l === 0 ? 'schwimmt' : `${l} Leben`));
    k.innerHTML = ordne(h.karten).map((c) => Cards.svg(c)).join('');
    li.append(Figuren.bild(state.players[h.seat].avatar), n, k, el('em', h.wert.art === 'feuer' ? 'wort' : '', R.text(h.wert))); ul.append(li);
  }
  const row = el('div', 'btns'), b = (t, c, fn) => { const x = el('button', 'btn ' + c, t); x.onclick = fn; row.append(x); return x; };
  d.replaceChildren(kopf, ul);
  if (over && state.abend) Abend.ende(state, d, b, send, lock);
  else if (over) {
    const yes = state.votes.includes(state.seat), fehlt = state.players.filter((p, i) => !p.bot && !p.standin && !state.votes.includes(i)).map((p) => p.name);
    b(yes ? `Warte auf ${liste(fehlt)}` : 'Revanche', 'primary', () => { lock(); send({ type: 'rematch' }); }).disabled = yes;
    if (!yes && state.votes.length) d.append(el('p', 'tally', `${liste(state.votes.map((i) => nm(i)))} ${state.votes.length > 1 ? 'wollen' : 'will'} eine Revanche.`));
    b('Zurück zum Tisch', '', () => { lock(); send({ type: 'toLobby' }); });
  } else if (!dabei(g, state.seat)) b('Weiter zuschauen', 'primary', () => { gesehen = key; d.close(); });
  else if (state.players[state.seat].standin) b('Selber weiterspielen', 'primary', () => send({ type: 'back' }));
  else {
    const done = g.ready.includes(state.seat), offen = state.players.map((_, i) => i).filter((i) => dabei(g, i) && !g.ready.includes(i) && !state.players[i].bot && !state.players[i].standin);
    b(!done ? 'Weiter' : !offen.length ? 'Gleich geht es weiter' : offen.length > 3 ? `Warte auf ${offen.length} Spieler` : `Warte auf ${liste(offen.map((i) => nm(i)))}`, 'primary', () => act({ type: 'ready' })).disabled = done;
  }
  d.append(row);
  if (!d.open) d.showModal();
  d.scrollTop = oben;
}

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
$('btn-safe').onclick = () => { safeTap = !safeTap; sicher = null; store.set('localStorage', 'watten-vertippschutz', safeTap || null); renderMenu(); if (state && state.game) renderKnoepfe(); };
$('btn-emute').onclick = () => { emoteMute = !emoteMute; store.set('localStorage', 'watten-emotes-stumm', emoteMute || null); renderMenu(); };
$('btn-stats').onclick = $('btn-lobby-stats').onclick = () => send({ type: 'stats', spiel: 'schwimmen' });
function showStats(m) {
  const d = $('dlg-stats'), F = [['partien', 'Partien'], ['siege', 'Siege'], ['untergegangen', 'Untergegangen'], ['einunddreissig', '31 gehabt'], ['feuer', 'Feuer'], ['leben', 'Leben verloren']];
  d.replaceChildren(el('h2', '', 'Statistik'));
  for (const p of m.list) {
    const w = el('section', 'zahlen'), dl = el('dl');
    for (const [k, t] of F) { const x = el('div'); x.append(el('dt', '', t), el('dd', '', p[k])); dl.append(x); }
    w.append(el('h3', '', p.name), dl); d.append(w);
  }
  if (m.gaeste.length) d.append(el('p', 'small', `Ohne Statistik, weil als Gast dabei: ${m.gaeste.join(', ')}.`));
  if (!m.konto) d.append(el('p', 'small', 'Leg auf der Startseite Name und PIN fest, dann zählt auch deine.'));
  d.append(el('p', 'small', m.durable ? 'Zählt nur Schwimmen. Wird dauerhaft gespeichert.' : 'Auf diesem kostenlosen Server geht die Statistik bei jedem Neustart verloren.'));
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
  const h = w * 1.765, at = (p, r = 0, s = 1) => `translate(${p.x - w / 2}px,${p.y - h / 2}px) rotate(${r}deg) scale(${s})`;
  const a = node.animate([{ transform: at(from, o.r0, o.s0), opacity: 1 }, { transform: at(to, o.r1, o.s1), opacity: o.fade ? 0 : 1 }],
    { duration: calm.matches ? 1 : ms, delay: calm.matches ? 0 : o.delay || 0, easing: 'cubic-bezier(.25,.75,.3,1)', fill: 'both' });
  return Promise.race([a.finished, wait(ms + (o.delay || 0) + 250)]);
}
/** Wo liegt eine Karte gerade? Eigene in der Hand, sonst bei der Figur. */
function ort(seat, c) {
  const b = seat === state.seat && $('hand2').querySelector(`.karte[data-c="${c}"]`);
  return mid(rect(b || (seat === state.seat ? $('hand2') : sitze[seat].fig)));
}
const inMitte = (c) => { const b = $('mitte').querySelector(`[data-c="${c}"]`); return mid(rect(b || $('mitte'))); };
const mw = () => { const k = $('mitte').querySelector('.karte'); return k ? rect(k).width : 70; };

async function animate(e, next) {
  const du = e.seat === next.seat, wer = e.seat != null ? (du ? 'Du' : nm(e.seat, next)) : '';
  switch (e.t) {
    case 'austeilen': {
      // Den Tisch schon zeigen, aber noch ohne Karten und mit den Leben von vorher
      gesehen = null; wahl = null; if ($('dlg-runde').open) $('dlg-runde').close();
      state = { ...next, idle: [], nurBots: false, game: { ...next.game, phase: 'austeilen', turn: null, leben: e.leben, hand: [], mitte: [], verdeckt: 0, geklopft: null, offen: null, letzte: [], ergebnis: null } };
      show('spiel'); renderAll([]); $('status').textContent = `${nm(e.geber)} mischt und teilt aus.`;
      Klang.play('mischen');
      if (calm.matches) { state = { ...next, game: { ...next.game, leben: e.leben } }; break; }
      const w = mw() * 0.8, c = mid(rect($('mitte'))), i = e.aktive.indexOf(e.geber), folge = [...e.aktive.slice(i + 1), ...e.aktive.slice(0, i + 1)];
      await wait(350);
      folge.forEach((_, k) => setTimeout(() => Klang.play('geben'), k * 130));
      await Promise.all([...folge.map((s, k) => { const z = s === next.seat ? mid(rect($('hand2'))) : mid(rect(sitze[s].fig)); return [0, 1, 2].map((j) => move(flyer(Cards.back, w), c, { x: z.x + (j - 1) * w * 0.35, y: z.y }, w, 380, { delay: k * 130 + j * 40, s1: s === next.seat ? 1.1 : 0.5, fade: s !== next.seat, r1: (j - 1) * 8 })); }).flat()]);
      // Ab hier so zeigen, wie es gleich weitergeht, damit ein sofortiges 31 von der richtigen Hand kommt
      state = { ...next, game: { ...next.game, phase: 'austeilen', turn: null, leben: e.leben, ergebnis: null, verdeckt: next.game.verdeckt } };
      $('fx').replaceChildren(); renderMitte([]); renderHand([{ t: 'austeilen' }]);
      break;
    }
    case 'wahl':
blase(e.seat, e.behalten ? 'Behalte ich!' : 'Ich nehm das andere!', 1800);
      Klang.play('karte'); await wait(500); break;
    case 'tausch': {
      const w = mw(), n = e.nimmt.length, ziel = rect($('mitte'));
      const platz = (j) => (n === 1 ? inMitte(e.nimmt[0]) : { x: ziel.left + ziel.width * ((j + 0.5) / 3), y: ziel.top + ziel.height / 2 });
      Klang.play('geben');
      if (calm.matches) break;
      const jobs = [...e.gibt.map((c, j) => [c, ort(e.seat, c), platz(j), du ? 1 : 0.55, 1]), ...e.nimmt.map((c, j) => [c, inMitte(c), du ? (n === 1 ? ort(e.seat, e.gibt[0]) : ort(e.seat, e.gibt[j])) : ort(e.seat, c), 1, du ? 1 : 0.55])];
      const weg = [...document.querySelectorAll('#mitte .karte,#hand2 .karte')].filter((b) => e.nimmt.includes(b.dataset.c) || (du && e.gibt.includes(b.dataset.c)));
      weg.forEach((b) => { b.style.visibility = 'hidden'; });
      await Promise.all(jobs.map(([c, von, nach, s0, s1], j) => move(flyer(Cards.svg(c), w), von, nach, w, 520, { delay: (j % n) * 50, s0, s1 })));
      break;
    }
    case 'schieben': blase(e.seat, 'Schieb!', 1300); await wait(300); break;
    case 'klopfen':
      Klang.play('klopfen');
      $('arena').classList.remove('beben'); void $('arena').offsetWidth; $('arena').classList.add('beben');
      blase(e.seat, 'Klopf, klopf!', 2200);
      moment(`<div class="gross"><b>Klopf!</b><span>${esc(wer)} ${e.mit ? `${du ? 'klopfst' : 'klopft'} mit!` : `${du ? 'hast' : 'hat'} geklopft. ${du ? 'Die andern haben' : 'Alle andern haben'} noch einen Zug.`}</span></div>`, 1450, 'klopfen');
      await wait(1200); break;
    case 'neueMitte': {
      toast('Alle haben geschoben: neue Mitte', 1500); Klang.play('mischen');
      if (calm.matches) break;
      const w = mw(), c = mid(rect($('mitte'))), orte = [...$('mitte').children].map((b) => mid(rect(b)));
      $('mitte').querySelectorAll('.karte').forEach((b) => { b.style.visibility = 'hidden'; });
      await Promise.all(e.alt.map((k, j) => move(flyer(Cards.svg(k), w), orte[j] || c, { x: c.x - w * 3, y: c.y + 20 }, w, 380, { fade: true, r1: -20, delay: j * 40 })));
      await Promise.all(e.mitte.map((k, j) => move(flyer(Cards.svg(k), w), { x: c.x + w * 3, y: c.y - 20 }, orte[j] || c, w, 420, { r0: 20, delay: j * 70 })));
      break;
    }
    case 'aufdecken': {
      const hand = (s) => e.haende.find((h) => h.seat === s).karten;
      const satz = (s) => `${esc(s === next.seat ? 'Du' : nm(s, next))} ${s === next.seat ? 'hast' : 'hat'}`;
      if (e.grund === 'feuer') {
        const f = Array.from({ length: 11 }, (_, k) => `<i class="flamme" style="--l:${k * 9 - 3}%;--d:${280 + (k * 97) % 260}ms"></i>`).join('');
        moment(`<div class="gross feuer">${f}<b>Feuer!</b><div class="reihe">${ordne(hand(e.feuer[0])).map((c) => Cards.svg(c)).join('')}</div><span>${satz(e.feuer[0])} drei Säue</span></div>`, 2300, 'feuer'); await wait(2200);
      } else if (e.grund === '31') {
        moment(`<div class="gross w31"><b>31!</b><div class="reihe">${ordne(hand(e.einund[0])).map((c) => Cards.svg(c)).join('')}</div><span>${satz(e.einund[0])} es geschafft</span></div>`, 1900); await wait(1750);
      } else { toast('Karten auf den Tisch!', 1000); await wait(900); }
      if (e.raus.length) {
        const wir = e.raus.includes(next.seat) && e.raus.length === 1;
        moment(`<div class="gross unter"><div class="sinkt">${e.raus.slice(0, 3).map((s) => Figuren.bild(next.players[s].avatar).outerHTML).join('')}${WELLE('#2f93ba', 120).replace('<svg', '<svg class="see"')}</div><b>Blubb!</b><span>${wir ? 'Du gehst unter' : `${esc(liste(e.raus.map((s) => nm(s, next))))} ${e.raus.length > 1 ? 'gehen' : 'geht'} unter`}</span></div>`, 2300, 'wasser'); await wait(2200);
      }
      break;
    }
  }
}
