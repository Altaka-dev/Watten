'use strict';
/*
 * Oberfläche fürs Musikquiz. Lieder, Zeit und Punkte verwaltet der Server; hier wird abgespielt und angezeigt.
 * Verbindung und Anfang arbeiten wie beim Spieleabend, das Konto steht in konto.js.
 */
const Q = QREGELN;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let session = null; try { session = JSON.parse(sessionStorage.getItem('musikquiz')); } catch { /* privat */ }
const saved = lies('musikquiz');
const sess = (s) => { session = s; try { if (s) sessionStorage.setItem('musikquiz', JSON.stringify(s)); else sessionStorage.removeItem('musikquiz'); } catch { /* privat */ } };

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
    if (session && !outbox.some((m) => ['create', 'join', 'resume'].includes(m.type))) outbox.unshift({ type: 'resume', spiel: 'musikquiz', code: session.code, token: session.token });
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
  switch (m.type) {
    case 'joined': { const s = { code: m.code, token: m.token, name: (konto && konto.name) || $('in-name').value.trim() || (session || saved || {}).name }; sess(s); merke('musikquiz', s); break; }
    case 'state': state = m; endeUm = m.rest == null ? 0 : performance.now() + m.rest; render(); break;
    case 'notice': toast({ away: `${m.name} ist weg.`, back: `${m.name} ist wieder da.` }[m.kind] || ''); break;
    case 'konto': if (!m.gestoert && konto) { if (!m.name) setKonto(null); else if (m.name !== konto.name) setKonto({ ...konto, name: m.name }); } break;
    case 'error': if (m.home) { goHome(m.message); if (m.pin) { $('lg-name').value = $('in-name').value.trim(); $('btn-person').click(); } } else { toast(m.message, 3500); if (state) render(); } break;
    case 'anderesSpiel': location.href = `/${m.spiel}?tisch=${m.code}`; break;
    case 'replaced': wanted = false; ws = null; goHome('Du bist jetzt in einem anderen Fenster dabei.', true); break;
  }
}

/* ---------- Musik ---------- */
/* Immer dasselbe Audio-Element: Handys erlauben Ton nur einem Element, das beim Antippen schon einmal gespielt hat. */
const STILLE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
const ton = new Audio(); ton.preload = 'auto';
let frei = false, geladenNr = null, gemeldet = null, endeUm = 0;
let laut = lies('musikquiz-laut') ?? 80, stumm = false;
function tonStand() { ton.volume = laut / 100; ton.muted = stumm || laut === 0; const s = ton.muted; $('btn-stumm').classList.toggle('aus', s); $('btn-stumm').setAttribute('aria-label', s ? 'Musik auf diesem Gerät einschalten' : 'Musik auf diesem Gerät ausschalten'); $('laut').value = stumm ? 0 : laut; }
function freigeben() {
  if (frei) return;
  const v = state && state.game;
  if (v && v.ton) { frei = true; if (v.phase !== 'laden') abspielen(); else ton.play().then(() => { if (state.game && state.game.phase === 'laden') ton.pause(); }).catch(() => {}); return; }
  frei = true; ton.src = STILLE; ton.play().catch(() => {});
}
addEventListener('click', freigeben, true);
function melden(type) { const v = state && state.game; if (!v || v.phase !== 'laden' || gemeldet === `${type}${geladenNr}`) return; gemeldet = `${type}${geladenNr}`; send({ type: 'act', action: { type, nr: v.nr } }); }
for (const e of ['canplaythrough', 'loadeddata']) ton.addEventListener(e, () => { if (geladenNr != null) melden('geladen'); });
ton.addEventListener('error', () => { if (geladenNr != null) melden('kaputt'); });
function tonAus() { ton.pause(); geladenNr = null; gemeldet = null; $('ton-an').hidden = true; }
function abspielen() {
  const v = state.game; if (!v) return;
  if (v.phase === 'raten') { const soll = v.zeit - Math.max(0, endeUm - performance.now()) / 1000; if (soll > 1.5) try { ton.currentTime = soll; } catch { /* noch nicht geladen */ } }
  ton.play().then(() => { $('ton-an').hidden = true; }).catch((e) => { if (e.name === 'NotAllowedError') { frei = false; $('ton-an').hidden = false; } });
}
let phaseVor = '';
function musik() {
  const v = state.game, jetzt = v ? `${v.nr}${v.phase}` : '';
  if (!v || v.phase === 'gameOver' || !v.ton) { if (!v || !v.ton) { ton.pause(); geladenNr = null; } phaseVor = jetzt; $('ton-an').hidden = true; return; }
  if (geladenNr !== v.ton) { geladenNr = v.ton; ton.pause(); ton.src = v.ton; ton.load(); phaseVor = ''; }
  if (v.phase !== 'laden' && phaseVor !== jetzt && ton.paused) abspielen();
  phaseVor = jetzt;
}
$('ton-an').onclick = () => { frei = true; abspielen(); };
$('btn-stumm').onclick = () => { stumm = !(stumm || laut === 0); if (!stumm && laut === 0) laut = 80; tonStand(); };
$('laut').oninput = () => { laut = Number($('laut').value); stumm = false; merke('musikquiz-laut', laut); tonStand(); };
tonStand();

/* ---------- Anfang ---------- */
function show(id) { for (const s of ['home', 'lobby', 'spiel', 'schluss']) $(s).hidden = s !== id; document.querySelector('.ecke').hidden = id !== 'home'; }
function goHome(msg, behalten) { for (const d of document.querySelectorAll('dialog[open]')) d.close(); if (session && !behalten) merke('musikquiz', null); sess(null); state = null; tonAus(); $('btn-resume').hidden = true; $('offline').hidden = true; show('home'); $('home-msg').textContent = msg || ''; }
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
  connect({ type: join ? 'join' : 'create', spiel: 'musikquiz', name, avatar: lies('watten-figur'), ...(join ? { code } : {}) });
});
$('btn-resume').onclick = () => { $('home-msg').textContent = 'Verbinde …'; connect({ type: 'resume', spiel: 'musikquiz', code: saved.code, token: saved.token }); session = saved; };


/* ---------- Lobby ---------- */
const regeln = (x) => send({ type: 'rules', rules: { ...state.rules, ...x } });
function chips(box, werte, an, klick, zu) {
  box.replaceChildren(...werte.map(([w, t]) => { const b = el('button', 'chip', t), ja = an(w); b.type = 'button'; b.setAttribute('aria-pressed', ja); b.disabled = zu; b.onclick = () => klick(w, ja); return b; }));
}
function mehrere(id, liste, titel) {
  const da = state.rules[id];
  chips($('w-' + id), [[null, 'Alle'], ...liste.map((w) => [w, titel(w)])], (w) => (w == null ? !da.length : da.includes(w)), (w, ja) => regeln({ [id]: w == null ? [] : ja ? da.filter((x) => x !== w) : [...da, w] }), !state.host);
}
const eins = (id, liste) => chips($('w-' + id), liste, (w) => state.rules[id] === w, (w) => regeln({ [id]: w }), !state.host);
function renderLobby() {
  document.title = 'Musikquiz'; $('lobby-code').textContent = state.code;
  $('leute').replaceChildren(...state.players.map((p) => { const li = el('li', p.online ? '' : 'weg'); li.append(Figuren.bild(p.avatar), el('b', '', p.name), el('small', '', !p.online ? 'getrennt' : p.id === state.ich ? 'das bist du' : p.host ? 'Gastgeber' : '')); return li; }));
  mehrere('jahrzehnte', Q.JAHRZEHNTE, (j) => (j < 2000 ? `${j - 1900}er` : `${j}er`)); mehrere('genres', Object.keys(Q.GENRES), (g) => Q.GENRES[g]);
  eins('modus', Object.entries(Q.MODI)); eins('anzahl', Q.ANZAHL.map((n) => [n, n])); eins('zeit', Q.ZEIT.map((n) => [n, n]));
  const n = state.menge, reicht = n >= Q.MINDESTENS;
  $('menge').textContent = !reicht ? 'Zu wenig Lieder für diese Auswahl. Nimm noch etwas dazu.' : n < state.rules.anzahl ? `${n} Lieder passen, so viele werden gespielt.` : `${n} Lieder passen dazu.`;
  $('menge').classList.toggle('schlecht', !reicht);
  $('btn-start').hidden = !state.host; $('btn-start').disabled = !reicht;
  $('lobby-msg').textContent = state.host ? '' : `${(state.players.find((p) => p.host) || {}).name || 'Der Gastgeber'} stellt ein und startet.`;
  if ($('dlg-avatar').open) renderFiguren();
}
function renderFiguren() {
  const ich = state.players[state.seat];
  $('figuren').replaceChildren(...ZEICHEN.AVATARE.map((a) => {
    const wer = state.players.find((p) => p.avatar === a.id), b = el('button', `awahl${ich.avatar === a.id ? ' mein' : ''}`); b.type = 'button';
    b.append(Figuren.bild(a.id), el('span', '', wer && wer !== ich ? wer.name : a.name)); b.disabled = !!wer && wer !== ich;
    b.onclick = () => { merke('watten-figur', a.id); send({ type: 'avatar', id: a.id }); }; return b;
  }));
}
$('btn-figur').onclick = () => { renderFiguren(); $('dlg-avatar').showModal(); };
$('btn-start').onclick = () => { $('btn-start').disabled = true; send({ type: 'start' }); };
for (const b of [$('btn-copy'), $('btn-copy2')]) b.onclick = async () => {
  const link = `${location.origin}/musikquiz?tisch=${state.code}`, t = 'Einladungslink kopieren';
  try { await navigator.clipboard.writeText(link); b.textContent = 'Link kopiert'; } catch { prompt('Einladungslink zum Kopieren:', link); }
  setTimeout(() => { b.textContent = t; }, 1800);
};
for (const b of [$('btn-leave'), $('btn-leave2')]) b.onclick = () => { send({ type: 'leave' }); wanted = false; const s = ws; ws = null; if (s) s.close(); goHome(''); history.replaceState(null, '', '/musikquiz'); };
$('btn-menu').onclick = () => { $('menu-code').textContent = state.code; $('btn-lobby').hidden = !state.host; $('dlg-menu').showModal(); };
$('btn-lobby').onclick = () => { $('dlg-menu').close(); send({ type: 'toLobby' }); };

/* ---------- Spiel ---------- */
let gezeigt = '', jahr = 1995;
const zahl = (n) => n.toLocaleString('de-DE');
function render() {
  const v = state.game;
  musik();
  if (!v) { gezeigt = ''; for (const d of [$('dlg-menu')]) if (d.open) d.close(); show('lobby'); renderLobby(); return; }
  if ($('dlg-avatar').open) $('dlg-avatar').close();
  if (v.phase === 'gameOver') { gezeigt = ''; if ($('dlg-menu').open) $('dlg-menu').close(); show('schluss'); renderSchluss(v); return; }
  show('spiel'); document.title = `Musikquiz, Lied ${Math.max(1, v.nr)}`;
  $('nr').textContent = `Lied ${Math.max(1, v.ton ? v.nr : Math.min(v.nr + 1, v.anzahl))} von ${v.anzahl}`;
  $('spiel').dataset.phase = v.phase;
  const key = `${v.nr}${v.phase}${v.ton ? 1 : 0}`, neu = key !== gezeigt; gezeigt = key;
  if (neu) renderBuehne(v);
  renderEingabe(v, neu); renderStand(v);
}
function renderBuehne(v) {
  const c = $('cover'), t = $('text'), l = v.loesung;
  c.style.backgroundImage = l && l.cover ? `url("${encodeURI(l.cover)}")` : ''; $('platte').classList.toggle('mitbild', !!(l && l.cover));
  if (v.phase === 'laden') t.replaceChildren(el('p', 'warte', v.ton ? 'Gleich geht’s los …' : 'Nächstes Lied wird gesucht …'));
  else if (v.phase === 'raten') t.replaceChildren(el('p', 'warte', v.modus === 'wahl' ? 'Welches Lied ist das?' : 'Aus welchem Jahr ist das Lied?'));
  else {
    const e = v.ergebnis[state.ich], d = e && e.wert != null ? e.wert - l.jahr : null;
    const satz = !e || e.wert == null ? 'Keine Antwort' : v.modus === 'wahl' ? (e.ok ? 'Richtig!' : 'Leider falsch') : e.ok ? 'Genau getroffen!' : `${Math.abs(d)} ${Math.abs(d) === 1 ? 'Jahr' : 'Jahre'} daneben`;
    t.replaceChildren(el('h2', '', l.titel), el('p', 'wer', `${l.interpret}, ${l.jahr}`), el('p', `urteil ${e && e.plus ? 'gut' : 'schlecht'}`, e && e.plus ? `${satz} +${zahl(e.plus)}` : satz));
    if (l.link && l.link.startsWith('https://www.deezer.com/')) { const a = el('a', 'quelle', 'Auf Deezer anhören'); a.href = l.link; a.target = '_blank'; a.rel = 'noopener'; t.append(a); }
    Klang.play(e && e.ok ? 'treffer' : e && e.plus ? 'stich' : 'narr');
  }
}
function antworte(wert) { send({ type: 'act', action: { type: 'antwort', nr: state.game.nr, wert } }); navigator.vibrate?.(15); }
function renderEingabe(v, neu) {
  const box = $('eingabe');
  if (v.phase === 'laden') { if (neu) box.replaceChildren(); return; }
  if (v.modus === 'wahl') {
    const offen = v.phase === 'aufloesung', fest = v.meine != null;
    if (neu || !box.firstChild) box.replaceChildren(...v.optionen.map((o, i) => { const b = el('button', 'antwort'); b.type = 'button'; b.append(el('b', '', o.titel), el('span', '', o.interpret), el('em')); b.onclick = () => { for (const x of box.querySelectorAll('.antwort')) x.disabled = true; b.classList.add('mein'); antworte(i); }; return b; }));
    [...box.querySelectorAll('.antwort')].forEach((b, i) => {
      if (offen || fest) b.disabled = true;
      b.classList.toggle('mein', v.meine === i); b.classList.toggle('ja', offen && i === v.loesung.n); b.classList.toggle('nein', offen && v.meine === i && i !== v.loesung.n);
      if (offen) b.querySelector('em').textContent = state.players.filter((p) => v.ergebnis[p.id] && v.ergebnis[p.id].wert === i).map((p) => p.name).join(', ');
    });
  } else if (v.phase === 'raten') {
    if (neu || !box.firstChild) {
      const z = el('output', 'jahr', jahr), s = el('input'), m = el('button', 'btn', '−1'), p = el('button', 'btn', '+1'), ok = el('button', 'btn primary wide', 'Festlegen'), r = el('div', 'jreihe');
      s.type = 'range'; s.min = Q.JAHR_VON; s.max = Q.JAHR_BIS; s.value = jahr; s.setAttribute('aria-label', 'Jahr'); m.type = p.type = ok.type = 'button'; ok.id = 'btn-fest'; m.setAttribute('aria-label', 'Ein Jahr früher'); p.setAttribute('aria-label', 'Ein Jahr später');
      const setz = (j) => { jahr = Math.max(Q.JAHR_VON, Math.min(Q.JAHR_BIS, j)); z.textContent = jahr; s.value = jahr; };
      s.oninput = () => setz(Number(s.value)); m.onclick = () => setz(jahr - 1); p.onclick = () => setz(jahr + 1);
      ok.onclick = () => { for (const x of [s, m, p, ok]) x.disabled = true; antworte(jahr); };
      r.append(m, s, p); box.replaceChildren(z, r, ok);
    }
    if (v.meine != null) { for (const x of box.querySelectorAll('input,button')) x.disabled = true; box.querySelector('.jahr').textContent = v.meine; $('btn-fest').textContent = 'Festgelegt, warte auf die andern'; }
  } else if (neu) {
    const ul = el('ul', 'tipps');
    state.players.filter((p) => v.ergebnis[p.id]).sort((a, b) => v.ergebnis[b.id].plus - v.ergebnis[a.id].plus).forEach((p) => { const e = v.ergebnis[p.id], li = el('li', p.id === state.ich ? 'binich' : ''); li.append(el('span', '', p.name), el('b', '', e.wert ?? 'kein Tipp'), el('em', '', `+${zahl(e.plus)}`)); ul.append(li); });
    box.replaceChildren(ul);
  }
  if (v.phase === 'aufloesung' && state.host && !box.querySelector('.weiter')) { const b = el('button', 'btn primary wide weiter', v.letztes ? 'Zum Endstand' : 'Nächstes Lied'); b.type = 'button'; b.onclick = () => { b.disabled = true; send({ type: 'act', action: { type: 'weiter' } }); }; box.append(b); }
}
const rang = (v) => [...state.players].sort((a, b) => (v.stand[b.id] || 0) - (v.stand[a.id] || 0));
function renderStand(v) {
  $('stand').replaceChildren(...rang(v).map((p) => {
    const li = el('li', `${p.id === state.ich ? 'binich' : ''}${p.online ? '' : ' weg'}${v.phase === 'raten' && v.fertig.includes(p.id) ? ' fertig' : ''}`), e = v.ergebnis && v.ergebnis[p.id];
    li.append(Figuren.bild(p.avatar), el('b', '', p.name), el('span', '', zahl(v.stand[p.id] || 0)));
    if (e && e.plus) li.append(el('em', '', `+${zahl(e.plus)}`));
    if (v.phase === 'raten' && v.fertig.includes(p.id)) li.append(el('i', 'haken', '✓'));
    return li;
  }));
}
function renderSchluss(v) {
  const l = rang(v), beste = v.stand[l[0].id] || 0, sieger = l.filter((p) => (v.stand[p.id] || 0) === beste);
  document.title = 'Musikquiz'; tonAus();
  $('s-titel').textContent = l.length === 1 ? 'Geschafft!' : !beste ? 'Das war schwer!' : sieger.length > 1 ? 'Unentschieden!' : sieger[0].id === state.ich ? 'Du hast gewonnen!' : `${sieger[0].name} gewinnt!`;
  let platz = 0, vor = null;
  $('s-liste').replaceChildren(...l.map((p, i) => {
    const n = v.stand[p.id] || 0, r = v.richtig[p.id] || 0; if (n !== vor) { platz = i + 1; vor = n; }
    const li = el('li', `${n === beste && beste ? 'erster' : ''}${p.id === state.ich ? ' binich' : ''}`), t = el('div');
    t.append(el('b', '', p.name), el('small', '', v.modus === 'wahl' ? `${r} von ${v.nr} richtig` : `${r} mal genau getroffen`)); li.append(el('span', 'platz1', platz), Figuren.bild(p.avatar), t, el('strong', '', zahl(n))); return li;
  }));
  const k = (t, c, f) => { const b = el('button', `btn ${c}`, t); b.type = 'button'; b.onclick = () => { b.disabled = true; f(); }; return b; };
  $('s-knoepfe').replaceChildren(...(state.host ? [k('Nochmal, gleiche Auswahl', 'primary', () => send({ type: 'rematch' })), k('Andere Musik wählen', '', () => send({ type: 'toLobby' }))] : [el('p', 'hint', `${(state.players.find((p) => p.host) || {}).name || 'Der Gastgeber'} entscheidet, wie es weitergeht.`)]));
}

/* Zeit: Ring um die Platte und Sekunden in der Mitte */
(function uhr() {
  const v = state && state.game;
  if (v && !$('spiel').hidden) {
    const rest = Math.max(0, endeUm - performance.now()) / 1000, an = v.phase === 'raten';
    $('ring').style.strokeDashoffset = an ? 100 - Math.min(100, (rest / v.zeit) * 100) : 100;
    const s = an ? String(Math.ceil(rest)) : ''; if ($('sek').textContent !== s) $('sek').textContent = s;
    $('platte').classList.toggle('knapp', an && rest <= 5);
  }
  requestAnimationFrame(uhr);
})();

if (session) setTimeout(() => connect());
else if (saved && saved.token && (!urlCode || urlCode === saved.code)) { $('btn-resume').hidden = false; $('btn-resume').textContent = `Am Tisch ${saved.code} weiterspielen`; }
