'use strict';
/* Oberfläche. Alle Regeln und Karten verwaltet der Server; hier wird nur angezeigt. */
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const R = REGELN;
const KRIT = R.KRIT_NAME;
const istKrit = (c, g) => R.kritische(g.rules).includes(c);
const RANKS = R.WERTE;
const SUITS = ['E', 'G', 'H', 'S'];

['E7', 'S7', 'HK', 'GO', 'EA'].forEach((c, i) => {
  const d = el('div'); d.innerHTML = Cards.svg(c); d.style.transform = `rotate(${(i - 2) * 13}deg)`; $('fan').append(d);
});

/* ---------- Speicher ---------- */
const store = {
  get(area, k) { try { return JSON.parse(window[area].getItem(k)); } catch { return null; } },
  set(area, k, v) { try { v == null ? window[area].removeItem(k) : window[area].setItem(k, JSON.stringify(v)); } catch { /* privat */ } },
};
let session = store.get('sessionStorage', 'watten');       // dieser Tab
const saved = store.get('localStorage', 'watten');         // dieses Gerät
let konto = store.get('localStorage', 'watten-konto');      // { name, key }, wenn auf diesem Gerät angemeldet
function remember(s) { session = s; store.set('sessionStorage', 'watten', s); store.set('localStorage', 'watten', s); }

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
    if (session && !outbox.some((m) => ['create', 'join', 'resume'].includes(m.type))) outbox.unshift({ type: 'resume', spiel: 'watten', code: session.code, token: session.token });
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
const act = (action) => { lock(); send({ type: 'act', action }); };
function lock() { document.querySelectorAll('#panel button,#hand button,#dlg-round button').forEach((b) => { b.disabled = true; }); }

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
    case 'sign': { const d = state && state.game && seatDom[posOf(m.seat)]; if (d && d.fig) Figuren.sign(d.fig, m); break; }
    case 'emote': showEmote(m); break;
    case 'stich': sagen(m.seat, [...ZEICHEN.STICH.saetze, ...ZEICHEN.STICH.antworten][m.n], ZEICHEN.STICH.dauer); break;
    case 'stats': showStats(m); break;
    case 'konto': kontoStand(m); break;
    case 'claimWait': {
      const d = $('dlg-claim'); d.replaceChildren(el('h2', '', 'Kurz warten'), el('p', '', `${m.partner} muss bestätigen, dass du es bist.`));
      const b = el('button', 'btn', 'Abbrechen'); b.onclick = () => { send({ type: 'cancelClaim' }); d.close(); }; d.append(b);
      d.dataset.mode = 'wait'; if (!d.open) d.showModal(); break;
    }
    case 'error':
      if (m.home) { closeDialogs(); goHome(m.message); if (m.pin) openLogin($('in-name').value.trim(), m.message); } else { toast(m.message, 2200); if (state) renderAll(); }
      break;
    case 'anderesSpiel': location.href = `/${m.spiel}?tisch=${m.code}`; break;
    case 'replaced': wanted = false; ws = null; session = null; store.set('sessionStorage', 'watten', null); goHome('Du spielst jetzt in einem anderen Fenster weiter.', true); break;
  }
}

/* ---------- Bildschirme ---------- */
function show(id) { document.body.classList.toggle('playing', id === 'game'); for (const s of ['home', 'lobby', 'game']) $(s).hidden = s !== id; }
function homeMsg(t) { $('home-msg').textContent = t || ''; }
function closeDialogs() { for (const d of ['dlg-round', 'dlg-claim', 'dlg-menu', 'dlg-stats', 'dlg-rules', 'dlg-regeln', 'dlg-blatt', 'dlg-avatar', 'dlg-login', 'dlg-konto']) if ($(d).open) $(d).close(); }
function goHome(msg, keepSaved) {
  if (session && !keepSaved) store.set('localStorage', 'watten', null);
  session = null; store.set('sessionStorage', 'watten', null);
  state = null; queue.length = 0; $('btn-resume').hidden = true; $('offline').hidden = true;
  document.title = 'Watten'; show('home'); homeMsg(msg);
}

const urlCode = (new URLSearchParams(location.search).get('tisch') || '').toUpperCase().slice(0, 5);
$('in-code').value = urlCode;
if (saved && saved.name) $('in-name').value = saved.name;
if (urlCode) $('btn-join').classList.add('primary'), $('btn-create').classList.remove('primary');
$('form-home').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = konto ? konto.name : $('in-name').value.trim(), code = $('in-code').value.trim();
  const how = e.submitter ? e.submitter.value : (code ? 'join' : 'create');
  const join = how === 'join' || (document.activeElement === $('in-code') && code);
  if (join && code.length !== 5) { homeMsg('Der Einladungscode hat fünf Buchstaben.'); return; }
  homeMsg('Verbinde …'); session = null;
  const avatar = store.get('localStorage', 'watten-figur');
  connect(join ? { type: 'join', name, code, avatar } : { type: 'create', name, avatar });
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
$('btn-meine').onclick = async () => { try { const m = await frage({ type: 'stats' }); $('dlg-konto').close(); showStats(m); } catch (e) { toast(e.message, 3000); } };
document.querySelectorAll('dialog .zu').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
renderKonto();

$('btn-resume').onclick = () => { homeMsg('Verbinde …'); session = saved; connect({ type: 'resume', spiel: 'watten', code: saved.code, token: saved.token }); };
if (session) connect();
else if (saved && saved.token && (!urlCode || urlCode === saved.code)) { $('btn-resume').hidden = false; $('btn-resume').textContent = `Am Tisch ${saved.code} weiterspielen`; }

$('btn-copy').onclick = async () => {
  const link = `${location.origin}/?tisch=${state.code}`;
  try { await navigator.clipboard.writeText(link); $('btn-copy').textContent = 'Link kopiert'; }
  catch { prompt('Einladungslink zum Kopieren:', link); }
  setTimeout(() => { $('btn-copy').textContent = 'Einladungslink kopieren'; }, 2000);
};
$('btn-start').onclick = () => send({ type: 'start' });
$('btn-lobby-leave').onclick = () => { send({ type: 'leave' }); goHome(); };
$('btn-leave').onclick = () => {
  if (!confirm('Tisch verlassen? Dein Platz bleibt frei, und du kannst später weiterspielen.')) return;
  send({ type: 'leave' }); wanted = false; const s = ws; ws = null; s && s.close();
  store.set('sessionStorage', 'watten', null); location.href = location.pathname;
};
function openRules() { regelText(state.game ? state.game.rules : state.rules); $('dlg-rules').showModal(); $('dlg-rules').scrollTop = 0; }
$('btn-rules').onclick = () => { $('dlg-menu').close(); openRules(); };
$('btn-lobby-rules').onclick = openRules;
$('btn-regeln').onclick = () => { renderRegeln(); $('dlg-regeln').showModal(); $('dlg-regeln').scrollTop = 0; };
$('dlg-round').addEventListener('cancel', (e) => e.preventDefault());
$('dlg-claim').addEventListener('cancel', (e) => e.preventDefault());

$('btn-bot').onclick = () => send({ type: 'addBot' });
for (const x of $('mode').children) x.onclick = () => send({ type: 'size', n: +x.dataset.n });
$('bm-minus').onclick = () => send({ type: 'bummerl', n: Math.max(1, state.bummerl - 1) });
$('bm-plus').onclick = () => send({ type: 'bummerl', n: state.bummerl ? Math.min(state.maxBummerl, state.bummerl + 1) : 1 });
$('bm-endless').onclick = () => send({ type: 'bummerl', n: state.bummerl ? 0 : 2 });

/* ---------- Regeln: Auswahl und Erklärung ---------- */
const regelName = (r) => (R.vorlage(r) ? R.vorlage(r).name : 'Eigene Mischung');
const regelKurz = (r) => R.SCHALTER.map((s) => [s, s.werte.find(([w]) => w === r[s.id])[1]]).map(([s, w]) => (s.id === 'punkte' ? `bis ${w}`
  : s.id === 'krit' ? (r.krit === 'ohne' ? 'ohne Kritische' : `Kritische ${w}`) : s.id === 'weli' ? (r.krit === 'weli' || r.weli === 'ohne' ? '' : r.weli === 'trumpf' ? 'Weli immer Trumpf' : 'Weli zählt zu Schell')
    : s.id === 'guate' ? (r.guate ? 'mit Guatem' : '') : r.zwang === 'trumpf' ? 'Trumpf zugeben' : '')).filter(Boolean).join(', ');
function renderRegeln() {
  const r = state.rules, set = (x) => send({ type: 'rules', rules: { ...r, ...x } }), v = R.vorlage(r);
  const wahl = (cls, on, fn, ...inhalt) => { const b = el('button', `${cls}${on ? ' an' : ''}`); b.type = 'button'; b.append(...inhalt); b.setAttribute('aria-pressed', String(on)); b.onclick = fn; return b; };
  const fokus = document.activeElement && document.activeElement.dataset.k;
  $('vorlagen').replaceChildren(...R.VORLAGEN.map((x) => { const b = wahl('vorlage', v === x, () => set(x.r), el('strong', '', x.name), el('span', '', x.text)); b.dataset.k = x.id; return b; }));
  $('schalter').replaceChildren(...R.SCHALTER.map((s) => {
    const w = el('div', 'schalter'), row = el('div', 'werte'); w.append(el('strong', '', s.name), row);
    w.setAttribute('role', 'group'); w.setAttribute('aria-label', s.name);
    for (const [wert, name] of s.werte) {
      const b = wahl('btn', r[s.id] === wert, () => set({ [s.id]: wert, ...(s.id === 'krit' && r.krit === 'weli' && wert === 'bayern' ? { weli: 'ohne' } : {}) }), name);
      b.dataset.k = s.id + wert; b.disabled = s.id === 'weli' && r.krit === 'weli' && wert !== 'trumpf'; row.append(b);
    }
    if (s.id === 'weli' && r.krit === 'weli') w.append(el('small', '', 'Der Weli ist hier selbst ein Kritischer.'));
    return w;
  }));
  if (fokus) { const b = $('dlg-regeln').querySelector(`[data-k="${fokus}"]`); if (b) b.focus(); }
}
function regelText(r) {
  const h = R.haubiName(r), krit = R.kritische(r), art = { HK: 'Herz-König', S7: 'Schell-Siebener', S6: 'Schell-Sechser', E7: 'Eichel-Siebener' };
  const namen = krit.map((c) => `${KRIT[c]} (${art[c]})`).join(', '), weli = r.weli !== 'ohne' && r.krit !== 'weli';
  const reihe = [namen, r.guate && 'der Guate (der Trumpf eins über dem Schlag, bei Sau der Siebener)', `der ${h.replace('Rechter', 'Rechte')} (Schlag in der Trumpffarbe)`, 'die übrigen Schläge', `die Trümpfe${weli && r.weli === 'trumpf' ? ' mit dem Weli als kleinstem' : ''}`, 'die ausgespielte Farbe'].filter(Boolean).join(', dann ');
  const T = {
    staerke: ['Stärke der Karten', `Von oben nach unten: ${reihe}. Bei gleichen Schlägen gewinnt der zuerst gespielte.`],
    weli: ['Weli', !weli ? '' : `Der Schell-Sechser ist die 33. Karte. ${r.weli === 'trumpf' ? 'Er ist immer der kleinste Trumpf, egal welche Farbe angesagt ist.' : 'Er ist die kleinste Schell und nur Trumpf, wenn Schell Trumpf ist.'} Wird er als Schlag angesagt, ist er selbst der ${h.replace('Rechter', 'Rechte')}, und weitere Schläge${r.guate ? ' oder einen Guaten' : ''} gibt es in der Runde nicht.`],
    abheben: ['Abheben', krit.length ? 'Rechts vom Geber wird abgehoben. Liegt unten eine Kritische, darfst du sie nehmen; dann schaut der Geber, und so weiter. Findet einer keine Kritische, wird ausgeteilt.' : 'Rechts vom Geber wird abgehoben, dann wird ausgeteilt.'],
    zwang: r.zwang === 'haubi' ? ['Trumpf-Oder', `Eröffnet der ${h.replace('Rechter', 'Rechte')} den ersten Stich, müssen alle anderen Trumpf${krit.length ? ' oder eine Kritische' : ''} spielen. Wer das nicht hat, spielt, was er will. Wird er weggestochen, dürfen alle danach frei spielen. Sonst gilt freie Kartenwahl.`]
      : ['Trumpf zugeben', `Wird Trumpf ausgespielt, musst du Trumpf zugeben, wenn du einen hast. Stattdessen darfst du immer einen Schlag${krit.length ? ' oder eine Kritische' : ''} spielen. Kommt eine andere Karte, gilt freie Kartenwahl.`],
    gestrichen: ['Gestrichen', `Ab ${r.punkte - 2} Punkten entscheidet das Team nach der Ansage, ob es spielt. Geht es, bekommen die Gegner 2 Punkte. Spielt es, zählt die Runde 3, und es wird nicht geboten.`],
    absprache: ['Absprechen', 'Zu viert könnt ihr euch über den Knopf „Stich“ ausmachen, wer den Stich macht: „Ich mach ihn!“, „Mach du!“ oder „Kannst du?“. Alle hören mit, niemand muss sich daran halten, und bluffen ist erlaubt.'],
    drei: ['Alle drei Kritischen', !krit.length ? '' : `Wer ${kritListe(krit)} zusammen auf der Hand hat, legt sie sofort offen auf den Tisch und gewinnt die Runde. Das zählt immer 2 Punkte. Wer nichts ansagt, legt erst auf, wenn er seine Karten anschauen darf.`],
    deuten: ['Deuten', `Rechte Schulter (die mit der goldenen Klappe): Ich habe den ${h.replace('Rechter', 'Rechten')}. Linke Schulter ein- bis dreimal: so viele weitere Schläge. ${krit.length ? `Kussmund: ${KRIT[krit[0]]}. Rechtes Auge: ${KRIT[krit[1]]}. Linkes Auge: ${KRIT[krit[2]]}. ` : ''}Nach oben schauen: gar nichts. Tippe dazu auf die Schultern deiner Figur oder auf ${krit.length ? 'die Knöpfe' : 'den Knopf'} daneben. Alle sehen es, und bluffen ist erlaubt.`],
    bummerl: ['Bummerl', `Wer eine Partie bis ${r.punkte} verliert, bekommt ein Bummerl, und es geht bei null weiter. Wer zuerst die eingestellte Zahl an Bummerln hat, hat das Spiel verloren.`],
  };
  $('rules-name').textContent = `${regelName(r)}: ${regelKurz(r)}`;
  for (const [k, [titel, text]] of Object.entries(T)) { const p = $('rt-' + k); p.hidden = !text; p.replaceChildren(el('b', '', titel + ':'), ' ' + text); }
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

function renderLobby() {
  const n0 = state.bummerl;
  $('bm-label').textContent = n0 ? `Gespielt wird auf ${n0} Bummerl` : 'Endlos spielen';
  $('bm-note').textContent = n0 === 0 ? 'Bummerl werden gezählt, Schluss ist, wann ihr wollt.' : n0 === 1 ? `Eine Partie bis ${state.rules.punkte} entscheidet.` : `Wer zuerst ${n0} Partien bis ${state.rules.punkte} verliert, verliert das Spiel.`;
  $('bm-ctl').hidden = !state.host;
  $('bm-minus').disabled = n0 <= 1; $('bm-plus').disabled = n0 >= state.maxBummerl;
  $('bm-endless').classList.toggle('primary', !n0); $('bm-endless').setAttribute('aria-pressed', String(!n0));
  $('lobby-code').textContent = state.code;
  const box = $('lobby-seats'); box.replaceChildren();
  state.players.forEach((p, i) => {
    const pos = posOf(i), w = el('div', `lseat l${pos} ${COLOR[i % 2]}${p ? '' : ' free'}`), b = el('button', 'sit');
    b.append(p ? Figuren.bild(p.avatar) : el('span', 'leer'), el('span', '', p ? p.name : 'Freier Platz'));
    if (p) b.append(el('small', '', !p.online ? 'getrennt' : i === state.seat ? 'das bist du' : p.host ? 'Gastgeber' : p.bot ? '' : pos === 2 && !two() ? 'dein Partner' : ''));
    if (i === state.seat) { b.append(el('span', 'wahl', 'Figur wählen')); b.onclick = openAvatars; }
    else b.onclick = () => send({ type: 'seat', seat: i });
    w.append(b);
    if (p && p.bot && state.host) { const r = el('button', 'rm', 'entfernen'); r.setAttribute('aria-label', `${p.name} entfernen`); r.onclick = () => send({ type: 'removeBot', seat: i }); w.append(r); }
    box.append(w);
  });
  if ($('dlg-avatar').open) renderAvatars();
  $('rg-label').textContent = `Regeln: ${regelName(state.rules)}`; $('rg-note').textContent = regelKurz(state.rules).replace(/^./, (x) => x.toUpperCase());
  $('btn-regeln').hidden = !state.host;
  if ($('dlg-regeln').open) { if (state.host) renderRegeln(); else $('dlg-regeln').close(); }
  const n = state.players.filter((p) => p && p.online).length, size = state.size;
  $('btn-bot').hidden = !state.host || state.players.every(Boolean);
  $('lobby-hint').textContent = two() ? 'Eins gegen eins, mit denselben Regeln.' : 'Gegenüber spielt zusammen. Zum Tauschen Platz antippen.';
  $('mode').hidden = !state.host;
  for (const x of $('mode').children) { const on = +x.dataset.n === size; x.classList.toggle('primary', on); x.setAttribute('aria-pressed', String(on)); }
  $('btn-start').hidden = !state.host; $('btn-start').disabled = n < size;
  $('lobby-msg').textContent = n < size ? `${n} von ${size} Plätzen besetzt.` : state.host ? '' : 'Alle da. Der Gastgeber startet das Spiel.';
}

/* ---------- Warteschlange: erst animieren, dann anzeigen ---------- */
const queue = [];
let pumping = false;
async function pump() {
  if (pumping) return;
  pumping = true;
  while (queue.length) {
    const m = queue.shift();
    const prev = state;
    const skip = document.hidden || !prev || !prev.game || queue.length > 4;
    if (!skip || m.events.some((e) => e.t === 'shuffle')) {
      for (const e of m.events) {
        if (document.hidden || queue.length > 4) break;
        try { await animate(e, m); } catch (err) { console.error(err); }
      }
    }
    $('fx').replaceChildren();
    if (!session) { queue.length = 0; break; }
    state = m;
    renderAll(m.events);
    const was = prev && prev.game && prev.game.gestrichen, g = m.game;
    if (was && g) for (const t of [0, 1]) if (g.gestrichen[t] && !was[t] && g.score[t] < g.rules.target) moment(`<div class="gross ${COLOR[t]}"><b>Gestrichen!</b><span>Team ${t ? 'Rot' : 'Blau'} hat ${g.score[t]} Punkte</span></div>`);
  }
  pumping = false;
}

/* ---------- Anzeige ---------- */
// Bildschirmplatz: 0 unten (ich), 1 links, 2 oben, 3 rechts. Zu zweit sitzt der Gegner oben.
const posOf = (seat, s = state) => (s.size === 2 ? (seat === s.seat ? 0 : 2) : (seat - s.seat + 4) % 4);
const two = () => state.size === 2;
const foe = () => nm((state.seat + 1) % state.size);                       // Name des Gegners im 2er-Spiel
const them = () => (two() ? foe() : 'die andern');
const theyGet = () => (two() ? `${foe()} bekommt` : 'Die andern bekommen');
const nm = (seat, s = state) => (s.players[seat] ? s.players[seat].name : '?');
const team = (seat) => seat % 2;
const bummerl = (n) => `${n || 'kein'} Bummerl`;
const COLOR = ['blau', 'rot']; // Team Blau: Plätze 0 und 2, Team Rot: 1 und 3
const OFFER = { tausch: 'Schlagtausch', schoenere: 'Schönere' };

function tagFor(card, g) {
  if (istKrit(card, g)) return ['krit', KRIT[card]];
  if (g.trumpf && g.schlag) {
    if (card === g.guater) return ['guat', 'Guater'];
    if (card === g.haubi) return ['haubi', R.haubiName(g.rules)];
    if (card[1] === g.schlag) return ['', 'Schlag'];
    if (R.istTrumpf(card, g.trumpf, g.schlag, g.rules)) return ['', 'Trumpf'];
  } else if (g.schlag && card[1] === g.schlag) return ['', 'Schlag'];
  return null;
}
function sortHand(hand, g) {
  const v = (c) => {
    const r = RANKS.indexOf(c[1]), s = SUITS.indexOf(c[0]), x = R.staerke(c, null, g.trumpf, g.schlag, g.rules);
    if (x >= 700) return x === 800 ? 800 - s : x;
    return (4 - s) * 10 + r;
  };
  return hand.slice().sort((a, b) => v(b) - v(a));
}

function renderAll(events = []) {
  if (!state) return;
  if (Abend.zeig(state)) return; // Spieleabend: gleich geht es los
  renderClaims();
  if (!state.game) { document.title = 'Watten'; closeRound(); show('lobby'); renderLobby(); return; }
  show('game');
  renderScore(); renderAnsage(); renderSeats(); renderCenter(); renderHand(events); renderPanel(); renderLetzter(); renderRound();
  const g = state.game;
  document.title = myMove(g) ? 'Du bist dran! Watten' : 'Watten';
}

function myMove(g) {
  if (g.phase === 'gestrichen') return g.deciding === team(state.seat);
  if (g.offer) return g.offer.to === state.seat;
  if (g.bid) return g.bid.team !== team(state.seat);
  return g.turn === state.seat;
}

function renderScore() {
  const g = state.game, me = team(state.seat);
  const board = el('div', 'board'), strip = el('div', 'strip');
  for (const t of [0, 1]) {
    const str = g.gestrichen[t] && g.score[t] < g.rules.target;
    const num = el('b', `num n${t}${str ? ' str' : ''}`, g.score[t]);
    num.setAttribute('aria-label', `Team ${t ? 'Rot' : 'Blau'}: ${g.score[t]} Punkte${str ? ', gestrichen' : ''}`);
    board.append(num);
    const col = el('div', COLOR[t]), row = el('div', 'who', t === me ? (two() ? 'Du' : 'Wir') : two() ? foe() : 'Andere');
    const won = el('span', 'won'); won.title = 'Stiche in dieser Runde'; won.setAttribute('aria-label', `${g.tricksWon[t]} Stiche`);
    for (let i = 0; i < 3; i++) won.append(el('i', i < g.tricksWon[t] ? 'on' : ''));
    const line = el('div', 'ln'); line.append(row, won); col.append(line);
    const notes = [];
    if (g.bummerl[t] || g.bummerlTarget !== 1) notes.push(`Bummerl ${g.bummerl[t]}${g.bummerlTarget ? `/${g.bummerlTarget}` : ''}`);
    const n = el('small', '', notes.join('')); if (str) { n.textContent = notes.length ? `${notes[0]}, ` : ''; n.append(el('em', '', 'gestrichen')); }
    col.append(n); strip.append(col);
  }
  $('score').replaceChildren(board, strip);
}

function renderAnsage() {
  const g = state.game, box = $('ansage'); box.replaceChildren();
  const dl = el('dl');
  const row = (k, v, icon) => { const d = el('div'), dd = el('dd'); if (icon) dd.innerHTML = icon; dd.append(v); d.append(el('dt', '', k), dd); dl.append(d); };
  row('Farbe', g.trumpf ? Cards.SUIT[g.trumpf] : 'noch offen', g.trumpf ? Cards.icon(g.trumpf) : '');
  row('Schlag', g.schlag ? Cards.RANK[g.schlag] : 'noch offen');
  if (g.guater) row('Guater', Cards.name(g.guater));
  const mini = el('div', 'mini');
  mini.innerHTML = g.trumpf ? Cards.svg(g.haubi) : Cards.back;
  mini.append(el('span', '', R.haubiName(g.rules)));
  box.append(dl, mini, el('div', 'worth', g.bid ? `Zählt ${g.value}, geboten ${g.bid.value}` : `Runde zählt ${g.value} Punkte`));
}

/* Jeder Platz wird einmal aufgebaut und danach nur aktualisiert, damit laufende Zeichen nicht abbrechen. */
const seatDom = [null, null, null, null];
const deuten = () => state.size === 4;
function buildSeat(pos, i) {
  const box = $('seat' + pos), key = `${i}/${state.size}/${state.code}/${state.players[i].avatar}/${state.game.rules.krit}`;
  if (seatDom[pos] && seatDom[pos].key === key) return seatDom[pos];
  const d = { key, plate: el('div'), nm: el('span', 'nm'), sub: el('div', 'sub'), backs: el('div', 'backs'), row: el('div', 'facerow'), bubble: el('div', 'bubble'), fig: null };
  d.fig = Figuren.make(state.players[i].avatar); d.fig.classList.add(COLOR[team(i)]); d.row.append(d.fig);
  if (!pos && deuten()) shoulderPads(d.fig);
  if (pos) d.row.append(d.backs);
  d.plate.append(d.nm);
  d.bubble.hidden = true;
  box.replaceChildren(d.row, d.plate, d.sub, d.bubble);
  return (seatDom[pos] = d);
}

function renderSeats() {
  const g = state.game;
  if (state.size === 2) for (const p of [1, 3]) { $('seat' + p).replaceChildren(); seatDom[p] = null; }
  state.players.forEach((p, i) => {
    const pos = posOf(i), d = buildSeat(pos, i);
    const active = g.phase === 'gestrichen' ? g.deciding === team(i) : g.offer ? g.offer.to === i : g.bid ? g.bid.team !== team(i) : g.turn === i;
    d.plate.className = `plate ${COLOR[team(i)]}${active ? ' turn' : ''}${p.online ? '' : ' off'}`;
    d.nm.textContent = p.name;
    const notes = [];
    if (p.standin) notes.push('Bot vertritt'); else if (!p.online) notes.push('getrennt');
    if (active) notes.push(g.bid || g.offer || g.phase === 'gestrichen' ? 'überlegt' : 'am Zug');
    if (g.dealer === i) notes.push('Geber');
    if (g.taken[i]) notes.push(`${g.taken[i]} Kritische`);
    d.sub.textContent = notes.join(', ');
    d.backs.replaceChildren();
    if (pos) for (let k = 0; k < g.counts[i]; k++) { const c = el('div'), x = k - (g.counts[i] - 1) / 2; c.innerHTML = Cards.back; c.style.transform = `rotate(${x * 7}deg) translateY(${x * x * 1.6}px)`; d.backs.append(c); }
  });
  renderSignControls();
}

/* ---------- Deuten ---------- */
let pauseUntil = 0, tapTimer = null, pauseTimer = null;
const taps = { right: false, left: 0 };
const canKrit = (g) => deuten() && g.hand.length > 0 && !['roundEnd', 'gameEnd', 'gameOver'].includes(g.phase);
const canShoulder = (g) => deuten() && ['gestrichen', 'play', 'trickEnd'].includes(g.phase);

function shoulderPads(fig) {
  for (const [side, label] of [['r', `Rechte Schulter: ${R.haubiName(state.game.rules)}`], ['l', 'Linke Schulter: weitere Schläge']]) {
    const b = el('button', 'pad pad-' + side); b.setAttribute('aria-label', label);
    b.onclick = () => {
      if (!state || !state.game || !canShoulder(state.game) || Date.now() < pauseUntil) return;
      if (side === 'r') taps.right = true; else taps.left = Math.min(ZEICHEN.MAX_LINKS, taps.left + 1);
      b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
      clearTimeout(tapTimer);
      tapTimer = setTimeout(() => { sendSign({ right: taps.right, left: taps.left }); taps.right = false; taps.left = 0; }, ZEICHEN.TIPP_WARTEN);
    };
    fig.append(b);
  }
}
function sendSign(m) {
  const n = m.krit ? 1 : (m.right ? 1 : 0) + m.left;
  pauseUntil = Date.now() + n * ZEICHEN.DAUER + ZEICHEN.PAUSE + 150;
  send({ type: 'sign', ...m });
  renderSignControls();
  clearTimeout(pauseTimer);
  pauseTimer = setTimeout(renderSignControls, pauseUntil - Date.now() + 20);
}
const kritKeys = Object.keys({ ...ZEICHEN.KRITISCHE_ZEICHEN, ...ZEICHEN.WEITERE_ZEICHEN });
const kritButtons = Object.entries({ ...ZEICHEN.KRITISCHE_ZEICHEN, ...ZEICHEN.WEITERE_ZEICHEN }).map(([k, z]) => {
  const b = el('button', 'kbtn', z.name); b.setAttribute('aria-label', `${z.name} deuten`);
  b.onclick = () => { if (Date.now() >= pauseUntil && !tapTimerActive()) sendSign({ krit: k }); };
  $('krits').append(b); return b;
});
const tapTimerActive = () => taps.right || taps.left > 0;
function renderSignControls() {
  if (!state || !state.game) return;
  const g = state.game, pause = Date.now() < pauseUntil;
  $('krits').hidden = !deuten();
  kritButtons.forEach((b, i) => {
    const k = kritKeys[i], karte = R.zeichenKarte(k, g.rules), extra = Object.hasOwn(ZEICHEN.WEITERE_ZEICHEN, k);
    b.hidden = !karte && !extra;
    if (karte) { b.textContent = KRIT[karte]; b.setAttribute('aria-label', `${KRIT[karte]} deuten`); }
    b.disabled = pause || !canKrit(g);
  });
  const f = seatDom[0] && seatDom[0].fig;
  if (f) f.classList.toggle('ready', !pause && canShoulder(g));
}

/* ---------- Emotes ---------- */
let emoteMute = !!store.get('localStorage', 'watten-emotes-stumm'), emoteUntil = 0;
function showEmote(m) {
  if (emoteMute || !state || !state.game) return;
  const d = seatDom[posOf(m.seat)], e = ZEICHEN.EMOTES[m.n]; if (!d || !e) return;
  if (!e.bild) return sagen(m.seat, e.text, ZEICHEN.EMOTE_DAUER);
  const b = d.bubble; b.innerHTML = EmoteBilder[e.bild]; b.setAttribute('aria-label', e.name); b.classList.add('pic');
  blase(d, ZEICHEN.EMOTE_DAUER);
}
function sagen(seat, text, ms) {
  const d = state && state.game && seatDom[posOf(seat)]; if (!d || !text) return;
  d.bubble.classList.remove('pic'); d.bubble.removeAttribute('aria-label'); d.bubble.textContent = text;
  blase(d, ms);
}
function blase(d, ms) {
  const b = d.bubble;
  b.hidden = false; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  clearTimeout(d.bt); d.bt = setTimeout(() => { b.hidden = true; }, ms);
}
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
$('btn-emote').onclick = () => { stichKlappe(false); const o = $('emotes').hidden; $('emotes').hidden = !o; $('btn-emote').setAttribute('aria-expanded', String(o)); };
document.addEventListener('pointerdown', (e) => { if (!$('emotes').hidden && !e.target.closest('#emotes,#btn-emote')) closeEmotes(); });

/* ---------- Absprache zum Stich ---------- */
let stichUntil = 0;
const stichKlappe = (auf) => { $('stiche').hidden = !auf; $('btn-stich').setAttribute('aria-expanded', String(auf)); };
const stichKnoepfe = ZEICHEN.STICH.saetze.map((t, n) => {
  const b = el('button', 'emo', t);
  b.onclick = () => {
    stichKlappe(false); if (Date.now() < stichUntil) return;
    stichUntil = Date.now() + ZEICHEN.STICH.pause + 100;
    send({ type: 'stich', n }); renderStich(); setTimeout(renderStich, ZEICHEN.STICH.pause + 120);
  };
  $('stiche').append(b); return b;
});
function renderStich() {
  const g = state && state.game; if (!g) return;
  const me = state.seat, liegt = (s) => g.trick.some((t) => t.seat === s);
  $('btn-stich').hidden = two();
  const geht = g.phase === 'play' && !g.bid && Date.now() >= stichUntil && !state.players[me].standin;
  stichKnoepfe.forEach((b, n) => { b.disabled = !geht || liegt(n === 0 ? me : (me + 2) % 4); });
  $('btn-stich').disabled = stichKnoepfe.every((b) => b.disabled);
  if ($('btn-stich').disabled) stichKlappe(false);
}
$('btn-stich').onclick = () => { closeEmotes(); stichKlappe($('stiche').hidden); };
document.addEventListener('pointerdown', (e) => { if (!$('stiche').hidden && !e.target.closest('#stiche,#btn-stich')) stichKlappe(false); });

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
$('btn-safe').onclick = () => { safeTap = !safeTap; lifted = null; store.set('localStorage', 'watten-vertippschutz', safeTap || null); renderMenu(); if (state && state.game) renderHand([]); };
$('btn-emute').onclick = () => { emoteMute = !emoteMute; store.set('localStorage', 'watten-emotes-stumm', emoteMute || null); renderMenu(); };
$('btn-stats').onclick = $('btn-lobby-stats').onclick = () => send({ type: 'stats' });
function verlaufZeigen(d, { partner, letzte }) {
  if (!letzte.length) { d.append(el('p', 'small', 'Hier stehen bald deine letzten Partien.')); return; }
  if (partner.length) {
    const t = el('table', 'stats'), head = el('tr');
    for (const h of ['Mit', 'Partien', 'Gewonnen']) head.append(el('th', '', h));
    t.append(head);
    for (const p of partner.slice(0, 8)) { const r = el('tr'); r.append(el('td', '', p.name), el('td', '', p.partien), el('td', '', `${p.siege} (${Math.round((p.siege / p.partien) * 100)} %)`)); t.append(r); }
    d.append(el('h3', '', 'Mit wem du gewinnst'), t);
  }
  const ul = el('ul', 'verlauf');
  for (const v of letzte) {
    const li = el('li'), wann = new Date(v.zeit).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
    li.append(el('b', v.won ? 'sieg' : 'nied', `${v.won ? 'Gewonnen' : 'Verloren'} ${v.punkte.join(' : ')}`), el('span', '', wann), el('small', '', `${v.mit ? `mit ${v.mit} ` : ''}gegen ${v.gegen.join(' und ')}`));
    ul.append(li);
  }
  d.append(el('h3', '', 'Deine letzten Partien'), ul);
}
function showStats(m) {
  const d = $('dlg-stats'), t = el('table', 'stats'), head = el('tr');
  for (const h of ['Name', 'Partien', 'Siege', 'Bummerl', 'Stiche']) head.append(el('th', '', h));
  t.append(head);
  for (const p of m.list) { const r = el('tr'); r.append(el('td', '', p.name), ...['partien', 'siege', 'bummerl', 'stiche'].map((k) => el('td', '', p[k]))); t.append(r); }
  d.replaceChildren(el('h2', '', 'Statistik'));
  if (m.list.length) d.append(t);
  if (m.gaeste.length) d.append(el('p', 'small', `Ohne Statistik, weil als Gast dabei: ${m.gaeste.join(', ')}.`));
  if (!m.konto) d.append(el('p', 'small', 'Leg auf der Startseite Name und PIN fest, dann zählt auch deine.'));
  if (m.ich) verlaufZeigen(d, m.ich);
  if (m.durable) d.append(el('p', 'small', 'Wird dauerhaft gespeichert.'));
  else d.append(el('p', 'small', 'Auf diesem kostenlosen Server geht die Statistik bei jedem Neustart verloren.'));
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
/** Höchstens 1,5 Sekunden, liegt über allem, nimmt keine Eingaben an und hält das Spiel nicht auf. */
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function moment(html, ms = 1450) {
  const m = $('moment'); m.innerHTML = html; clearTimeout(momentTimer);
  try { if (m.matches(':popover-open')) m.hidePopover(); m.showPopover(); } catch { m.classList.add('open'); }
  Klang.play('gross');
  momentTimer = setTimeout(() => { try { m.hidePopover(); } catch { m.classList.remove('open'); } m.replaceChildren(); }, ms);
}

function pack(cls, n) {
  const p = el('div', 'pk ' + cls), layers = Math.max(1, Math.ceil(n / 4));
  for (let i = 0; i < layers; i++) { const d = el('div'); d.innerHTML = Cards.back; d.style.transform = `translate(${-i * 0.6}px,${-i * 2}px)`; p.append(d); }
  return p;
}
function renderPile(g) {
  const pile = $('pile'); pile.replaceChildren(); pile.className = 'pile';
  if (g.phase !== 'cut' && g.phase !== 'peek') return;
  if (g.phase === 'peek') { pile.classList.add('up'); pile.append(pack('bot', g.deckCount - g.lifted), pack('top', g.lifted)); }
  else pile.append(pack('bot', g.deckCount));
}
function renderCenter() {
  const g = state.game;
  renderPile(g);
  for (let p = 0; p < 4; p++) { const s = document.querySelector('.slot.p' + p); s.replaceChildren(); s.className = 'slot p' + p; }
  for (const t of g.trick) {
    const s = document.querySelector('.slot.p' + posOf(t.seat));
    s.innerHTML = Cards.svg(t.card);
    if (g.winner != null) s.classList.add(g.winner === t.seat ? 'win' : 'lose');
  }
}

/* Vertippschutz: erster Tipp hebt an, zweiter spielt. Standard ist ein Tipp. */
let safeTap = !!store.get('localStorage', 'watten-vertippschutz'), lifted = null;
function tapCard(b, card, run) {
  if (!safeTap) { b.onclick = run; return; }
  if (lifted === card) b.classList.add('hoch');
  b.onclick = () => {
    if (lifted === card) { lifted = null; run(); return; }
    lifted = card;
    $('hand').querySelectorAll('.hoch').forEach((x) => x.classList.remove('hoch'));
    b.classList.add('hoch');
    $('status').textContent = `${Cards.name(card)}: Nochmal tippen zum ${state.game.phase === 'play' ? 'Ausspielen' : 'Ansagen'}.`;
  };
}

let warVerdeckt = 0; // so viele eigene Karten lagen zuletzt noch verdeckt
function renderHand(events) {
  const g = state.game, box = $('hand'); box.replaceChildren();
  box.classList.toggle('deal', events.some((e) => e.t === 'deal' || (e.t === 'schoenere' && e.packets.some((p) => p.seat === state.seat)) || (['schlag', 'trumpf'].includes(e.t) && warVerdeckt > 0 && !g.hidden)));
  if (box.classList.contains('deal') && !g.hidden) Klang.play('auffaechern');
  warVerdeckt = g.hidden;
  const myTurn = g.phase === 'play' && g.turn === state.seat && !g.bid;
  const say = g.turn === state.seat && ['schlag', 'trumpf'].includes(g.phase) && !g.offer ? g.phase : null;
  box.classList.toggle('say', !!say);
  if (!myTurn && !say) lifted = null;
  const total = g.hand.length + g.hidden;
  const fan = (b, k) => { const x = k - (total - 1) / 2; b.style.setProperty('--r', `${x * 4}deg`); b.style.setProperty('--y', `${x * x * 4}%`); };
  for (const [k, c] of sortHand(g.hand, g).entries()) {
    const b = el('button', 'card');
    fan(b, k); b.dataset.card = c; b.innerHTML = Cards.svg(c);
    b.setAttribute('aria-label', Cards.name(c));
    if (say && !g.sayable.includes(c)) { b.disabled = true; b.classList.add('no'); box.append(b); continue; }
    if (say) {
      // Ansagen: Die angetippte Karte bestimmt Schlag oder Trumpf
      const what = say === 'schlag' ? Cards.RANK[c[1]] : Cards.SUIT[c[0]];
      const tag = el('span', 'tag haubi'); if (say === 'trumpf') tag.innerHTML = Cards.icon(c[0]);
      tag.append(what); b.append(tag); b.classList.add('can');
      b.setAttribute('aria-label', `${what} ansagen (${Cards.name(c)})`);
      tapCard(b, c, () => act({ type: say, card: c }));
      box.append(b); continue;
    }
    const t = tagFor(c, g); if (t) b.append(el('span', 'tag ' + t[0], t[1]));
    if (myTurn && g.legal.includes(c)) { b.classList.add('can'); tapCard(b, c, () => act({ type: 'play', card: c })); }
    else { b.disabled = true; if (myTurn) b.classList.add('no'); }
    box.append(b);
  }
  // Wer nichts ansagt, sieht sein Blatt erst nach der Ansage seines Partners. Der Server schickt vorher nur die Anzahl.
  for (let k = 0; k < g.hidden; k++) { const b = el('div', 'card'); b.innerHTML = Cards.back; fan(b, g.hand.length + k); box.append(b); }
  box.setAttribute('aria-label', g.hidden ? `${g.hidden} verdeckte Karten` : 'Deine Karten');
}

let cutPos = 16;
let throwAsk = false; // Sicherheitsfrage beim Hinschmeißen offen?
function renderPanel() {
  const g = state.game, me = state.seat, box = $('panel'); box.replaceChildren();
  const status = $('status'); let text = '';
  const btn = (label, cls, fn) => { const b = el('button', 'btn ' + cls, label); b.onclick = fn; box.append(b); return b; };
  const mine = g.turn === me, who = g.turn != null ? nm(g.turn) : '';
  if (!g.canThrowIn) throwAsk = false;
  switch (g.phase) {
    case 'cut':
      if (mine) {
        const suche = R.kritische(g.rules).length > 0;
        text = !suche ? 'Du hebst ab.' : me === g.dealer || g.taken[me] ? 'Du darfst nach einer Kritischen schauen.' : 'Du hebst ab.';
        const w = el('div', 'cutter'), r = el('input');
        r.type = 'range'; r.min = 1; r.max = g.deckCount - 1; cutPos = r.value = Math.min(cutPos, g.deckCount - 1); r.setAttribute('aria-label', 'Wie viele Karten du abhebst');
        r.oninput = () => { cutPos = +r.value; };
        w.append(el('span', '', 'wenig'), r, el('span', '', 'viel')); box.append(w);
        btn(suche ? 'Abheben und schauen' : 'Abheben', 'primary', () => act({ type: 'cut', pos: +r.value }));
        btn('Nicht abheben, austeilen', '', () => act({ type: 'skipCut' }));
      } else text = `${who} ${g.taken.some(Boolean) || g.turn === g.dealer ? 'darf nach einer Kritischen schauen.' : 'hebt ab.'}`;
      break;
    case 'peek':
      if (mine) {
        const d = el('div', 'peekcard'); d.innerHTML = Cards.svg(g.peek.card); box.append(d);
        if (g.peek.kritisch) {
          text = `Unten liegt der ${KRIT[g.peek.card]}!`;
          btn(`${KRIT[g.peek.card]} nehmen`, 'primary', () => act({ type: 'take' }));
          btn('Liegen lassen', '', () => act({ type: 'leave' }));
        } else { text = 'Keine Kritische. Gleich wird ausgeteilt.'; btn('Weiter', '', () => act({ type: 'leave' })); }
      } else text = `${who} schaut unter den Stapel.`;
      break;
    case 'schlag':
    case 'trumpf': {
      const o = g.offer;
      if (o) {
        const what = o.type === 'tausch' ? 'Schlag und Farbe tauschen' : 'beide fünf neue Karten';
        const again = g.schlag ? ' Der Schlag wird dann neu angesagt.' : '';
        if (o.to === me) {
          text = `${nm(o.from)} bietet dir ${OFFER[o.type]} an: ${what}.${again}`;
          btn('Annehmen', 'primary', () => act({ type: 'accept' }));
          btn('Ablehnen', '', () => act({ type: 'decline' }));
        } else text = `${o.from === me ? 'Du bietest' : nm(o.from) + ' bietet'} ${OFFER[o.type]} an. ${nm(o.to)} überlegt.`;
        break;
      }
      if (g.phase === 'trumpf') text = mine ? `Schlag ist ${Cards.RANK[g.schlag]}. Tippe auf die Karte, deren Farbe du ansagst.` : `${who} sagt die Farbe an.`;
      else if (mine) text = 'Tippe auf die Karte, deren Schlag du ansagst.';
      else if (g.trumpfSeat === me) text = `${who} sagt den Schlag an, dann du die Farbe.`;
      else text = `${who} sagt den Schlag an.`;
      if (g.hidden) text += g.turn === (me + 2) % 4 ? ' Danach siehst du dein Blatt.' : ` Dein Blatt siehst du, sobald ${nm((me + 2) % 4)} angesagt hat.`;
      for (const t of g.offers) btn(`${OFFER[t]} anbieten`, '', () => act({ type: 'offer', offer: t }));
      break;
    }
    case 'gestrichen':
      if (g.deciding === team(me)) {
        text = two() ? 'Du bist gestrichen. Spielst du die Runde?' : 'Ihr seid gestrichen. Spielt ihr die Runde?';
        btn(`Spielen, zählt ${g.rules.gestrichenPlay}`, 'primary', () => act({ type: 'decide', play: true }));
        btn(`Gehen, ${g.rules.gestrichenFold} für ${them()}`, 'danger', () => act({ type: 'decide', play: false }));
      } else text = two() ? `${foe()} ist gestrichen und überlegt, ob die Runde gespielt wird.` : `${nm((me + 1) % 4)} und ${nm((me + 3) % 4)} sind gestrichen und entscheiden, ob sie spielen.`;
      break;
    case 'play':
      if (g.bid) {
        if (g.bid.team !== team(me)) {
          text = `${nm(g.bid.seat)} bietet ${g.bid.value}. ${two() ? 'Hältst du?' : 'Haltet ihr?'}`;
          const ask = state.ask, pal = (me + 2) % 4;
          if (ask && ask.to === me && ask.answer == null) {
            text = `${nm(ask.from)} fragt: Wie gut bist du aufgestellt?`;
            ZEICHEN.FRAGE.antworten.forEach((a, n) => btn(a, 'antwort', () => send({ type: 'answerAsk', n })));
          }
          btn(`Halten, zählt ${g.bid.value}`, 'primary', () => act({ type: 'hold' }));
          btn(`Gehen, kostet ${g.value}`, 'danger', () => act({ type: 'fold' }));
          if (!two() && !ask && state.players[pal].online) btn(`${nm(pal)} fragen`, '', () => send({ type: 'ask' }));
        } else text = `${g.bid.seat === me ? 'Du bietest' : nm(g.bid.seat) + ' bietet'} ${g.bid.value}. ${two() ? `${foe()} überlegt.` : 'Die andern überlegen.'}`;
        const q = state.ask;
        if (q && q.answer != null) text += ` ${q.to === me ? 'Deine Antwort' : nm(q.to)}: „${ZEICHEN.FRAGE.antworten[q.answer]}“.`;
        else if (q && q.to !== me) text += ` ${nm(q.to)} ist gefragt.`;
      } else {
        const oder = g.rules.zwang === 'haubi' && g.trickNo === 1 && g.trick.length && g.trick[0].card === g.haubi;
        const zugeben = g.rules.zwang === 'trumpf' && g.trick.length && g.legal.length && g.legal.length < g.hand.length;
        const weg = oder && R.ueberstochen(g.trick, g.trumpf, g.schlag, g.rules);
        text = mine ? (weg ? `${R.haubiName(g.rules)} weggestochen: Du darfst alles spielen.` : oder ? (g.legal.length < g.hand.length || g.hand.every((c) => R.istTrumpf(c, g.trumpf, g.schlag, g.rules) || istKrit(c, g)) ? 'Trumpf oder Kritisch! Du bist dran.' : 'Kein Trumpf, keine Kritische: Du darfst alles spielen.') : zugeben ? 'Du musst Trumpf zugeben.' : g.trick.length ? 'Du bist dran.' : 'Du spielst aus.') : `${who} ist am Zug.`;
        if (throwAsk) {
          text = `Wirklich hinschmeißen? ${theyGet()} ${g.value} Punkte.`;
          btn('Hinschmeißen', 'danger', () => { throwAsk = false; act({ type: 'throwIn' }); });
          btn('Weiterspielen', '', () => { throwAsk = false; renderPanel(); });
        } else {
          if (g.canRaise) btn(`${g.value + 1} bieten`, '', () => act({ type: 'raise' }));
          if (g.canThrowIn) btn('Hinschmeißen', '', () => { throwAsk = true; renderPanel(); });
        }
      }
      break;
    case 'trickEnd': text = g.winner === me ? 'Der Stich gehört dir.' : `Der Stich geht an ${nm(g.winner)}.`; break;
  }
  // Der Partner fragt „Kannst du?“
  if (state.frage && state.frage.to === me && g.phase === 'play' && !g.bid) {
    text = `${nm(state.frage.from)} fragt: Kannst du den Stich holen?${mine ? ' Du bist dran.' : ''}`;
    box.replaceChildren(); // Bieten und Hinschmeißen kommen nach der Antwort zurück
    ZEICHEN.STICH.antworten.forEach((t, n) => btn(t.replace('!', ''), 'antwort', () => send({ type: 'stich', n: 3 + n })));
  }
  // Verträumt: Die andern dürfen einen Bot einwechseln, der Vertretene kann jederzeit zurück
  if (state.players[me].standin) {
    text = 'Ein Bot spielt gerade für dich.';
    box.replaceChildren(); btn('Selber weiterspielen', 'primary', () => send({ type: 'back' }));
  } else if (state.idle.length && !state.idle.includes(me)) {
    btn(`Bot für ${state.idle.map((i) => nm(i)).join(' und ')}`, 'stups', () => send({ type: 'takeOver' }));
  }
  status.textContent = text; status.classList.toggle('mine', myMove(g));
  renderStich();
}

const kritListe = (cs) => cs.map((c) => KRIT[c]).join(', ').replace(/, ([^,]+)$/, ' und $1');
function closeRound() { if ($('dlg-round').open) $('dlg-round').close(); }
/** Der letzte Stich zum Nachschauen, solange die Runde läuft. */
function renderLetzter() {
  const l = state.game.letzter;
  Letzter.zeig(document.querySelector('.table'), 'tool', l && l.stich.map((x) => ({ html: Cards.svg(x.card), name: x.seat === state.seat ? 'Du' : nm(x.seat), sieg: x.seat === l.seat })), l && `${l.seat === state.seat ? 'Du hast' : `${nm(l.seat)} hat`} ihn gemacht.`);
}
function renderRound() {
  const g = state.game, d = $('dlg-round');
  if (!['roundEnd', 'gameEnd', 'gameOver'].includes(g.phase)) { closeRound(); return; }
  const me = team(state.seat), won = g.result.team === me, over = g.phase === 'gameOver', part = g.phase === 'gameEnd';
  const duo = !two(), names = (t) => (duo ? `${nm(t)} und ${nm(t + 2)}` : nm(t));
  const why = {
    tricks: `${won ? (duo ? 'Ihr habt' : 'Du hast') : names(g.result.team) + (duo ? ' haben' : ' hat')} drei Stiche gemacht.`,
    auflegen: `${g.result.seat === state.seat ? 'Du hast' : nm(g.result.seat) + ' hat'} ${kritListe(g.result.cards || [])} auf der Hand gehabt.`,
    fold: `${g.result.seat === state.seat ? 'Du bist' : nm(g.result.seat) + ' ist'} beim Bieten gegangen.`,
    throwIn: `${g.result.seat === state.seat ? 'Du hast' : nm(g.result.seat) + ' hat'} hingeschmissen.`,
    gestrichenFold: `${g.result.seat === state.seat ? 'Du hast' : nm(g.result.seat) + ' hat'} gestrichen auf die Runde verzichtet.`,
  }[g.result.reason];
  const faces = el('div', 'sieger');
  if (over || part) state.players.forEach((p, i) => { if (team(i) === g.result.team) { const b = Figuren.bild(p.avatar); b.classList.add(COLOR[team(i)]); faces.append(b); } });
  d.replaceChildren(faces,
    el('h2', '', over ? (won ? 'Gewonnen!' : 'Verloren') : part ? (won ? 'Partie gewonnen!' : `Bummerl für ${duo ? 'euch' : 'dich'}`) : won ? `Runde für ${duo ? 'euch' : 'dich'}` : `Runde für ${them()}`),
    el('p', '', `${why} Das gibt ${g.result.points} Punkte.`),
    el('div', 'big', `${g.score[me]} : ${g.score[1 - me]}`), el('div', '', duo ? 'Wir : Die andern' : `Du : ${foe()}`));
  if (part || (over && g.bummerlTarget !== 1)) d.append(el('p', 'tally', `${duo ? 'Wir haben' : 'Du hast'} ${bummerl(g.bummerl[me])}, ${them()} ${bummerl(g.bummerl[1 - me])}.`));
  const row = el('div', 'btns');
  const b = (t, c, fn) => { const x = el('button', 'btn ' + c, t); x.onclick = fn; row.append(x); return x; };
  if (over && state.abend) Abend.ende(state, d, b, send, lock);
  else if (over) {
    const yes = state.votes.includes(state.seat);
    const missing = state.players.filter((p, i) => !p.bot && !p.standin && !state.votes.includes(i)).map((p) => p.name);
    b(yes ? `Warte auf ${missing.join(' und ')}` : 'Revanche', 'primary', () => { lock(); send({ type: 'rematch' }); }).disabled = yes;
    if (!yes && state.votes.length) d.append(el('p', 'tally', `${state.votes.map((i) => nm(i)).join(' und ')} ${state.votes.length > 1 ? 'wollen' : 'will'} eine Revanche.`));
    b(duo ? 'Zurück zum Tisch, Teams ändern' : 'Zurück zum Tisch', '', () => { lock(); send({ type: 'toLobby' }); });
  } else {
    const done = g.ready.includes(state.seat);
    b(done ? `Warte auf ${them()} (${g.ready.length} von ${g.n})` : part ? 'Nächste Partie' : 'Nächste Runde', 'primary', () => act({ type: 'ready' })).disabled = done;
    if (part && state.host && !state.abend) b('Spiel beenden, zurück zum Tisch', '', () => { lock(); send({ type: 'toLobby' }); });
  }
  d.append(row);
  if (!d.open && won) Klang.play('punkte');
  if (!d.open) d.showModal();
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
const cw = () => rect($('pile')).width;
function handSpot(pos) {
  if (pos === 0) return mid(rect($('hand')));
  const b = $('seat' + pos).querySelector('.backs'); return mid(rect(b || $('seat' + pos)));
}

async function shuffleAnim(c, w, times) {
  const cards = Array.from({ length: 12 }, () => flyer(Cards.back, w));
  for (let k = 0; k < times; k++) {
    await Promise.all(cards.map((d, i) => move(d, { x: c.x, y: c.y - i * 1.2 }, { x: c.x + (i % 2 ? 1 : -1) * w * 0.62, y: c.y - i * 1.2 }, w, 190, { r1: i % 2 ? 7 : -7 })));
    await Promise.all(cards.map((d, i) => move(d, { x: c.x + (i % 2 ? 1 : -1) * w * 0.62, y: c.y - i * 1.2 }, { x: c.x, y: c.y - i * 1.2 }, w, 170, { delay: i * 14, r0: i % 2 ? 7 : -7 })));
  }
}
async function dealAnim(packets, next, c, w) {
  for (const p of packets) {
    if (p.n) Klang.play('geben');
    const tp = posOf(p.seat, next), jobs = [];
    for (let i = 0; i < p.n; i++) jobs.push(move(flyer(Cards.back, w), c, { x: handSpot(tp).x + (i - (p.n - 1) / 2) * (tp ? 8 : w * 0.6), y: handSpot(tp).y }, w, 300, { delay: i * 50, s1: tp ? 0.62 : 1 }));
    await Promise.all(jobs);
  }
}

async function animate(e, next) {
  const who = e.seat != null ? (e.seat === next.seat ? 'Du' : nm(e.seat, next)) : '';
  const du = e.seat === next.seat;
  const pos = e.seat != null ? posOf(e.seat, next) : 0;
  switch (e.t) {
    case 'shuffle': {
      // Tisch der neuen Runde schon zeigen, aber ohne Aktionen
      state = next; closeRound(); show('game'); renderScore(); renderAnsage(); renderSeats(); renderCenter(); renderHand([]);
      $('panel').replaceChildren(); $('status').textContent = `${nm(next.game.dealer)} mischt.`; $('status').classList.remove('mine');
      const pile = $('pile'), w = cw(), c = mid(rect(pile)); pile.replaceChildren();
      Klang.play('mischen');
      if (calm.matches) break;
      await shuffleAnim(c, w, 3);
      break;
    }
    case 'cut': {
      Klang.play('abheben');
      const pile = $('pile'), n = next.game.deckCount;
      $('panel').replaceChildren();
      pile.className = 'pile'; pile.replaceChildren(pack('bot', n - e.pos), pack('top', e.pos));
      await wait(60); pile.classList.add('up'); await wait(480);
      break;
    }
    case 'peekEnd': {
      if (e.took) {
        toast(du ? 'Du nimmst die Kritische' : `${who} nimmt eine Kritische`);
        Klang.play('geben');
        const w = cw(), p = $('pile').querySelector('.top');
        if (p) await move(flyer(Cards.back, w), mid(rect(p)), handSpot(pos), w, 550, { r0: 9, s1: pos ? 0.62 : 1 });
      } else if (!e.quiet) toast(e.found ? `${who} lässt die Kritische liegen` : 'Keine Kritische');
      const top = $('pile').querySelector('.top');
      if (top) { top.parentNode.prepend(top); await wait(40); $('pile').classList.remove('up'); await wait(460); }
      break;
    }
    case 'skipCut': toast(du ? 'Du hebst nicht ab' : `${who} hebt nicht ab`, 1000); await wait(500); break;
    case 'deal': {
      $('panel').replaceChildren(); $('status').textContent = `${nm(next.game.dealer)} teilt aus.`; $('status').classList.remove('mine');
      const w = cw(), c = mid(rect($('pile')));
      if (calm.matches) break;
      await dealAnim(e.packets, next, c, w);
      break;
    }
    case 'offer': toast(`${who} ${du ? 'bietest' : 'bietet'} ${OFFER[e.offer]} an`); break;
    case 'answer': toast(e.yes ? `${who} ${du ? 'nimmst' : 'nimmt'} an` : `${who} ${du ? 'lehnst' : 'lehnt'} ab`); await wait(e.yes ? 700 : 300); break;
    case 'schoenere': {
      $('panel').replaceChildren(); $('status').textContent = 'Schönere: neu gemischt wird für die zwei Ansager.'; $('status').classList.remove('mine');
      const w = cw(), c = mid(rect($('pile')));
      if (calm.matches) break;
      const back = e.packets.map((p) => {
        const tp = posOf(p.seat, next), from = handSpot(tp), box = tp ? $('seat' + tp).querySelector('.backs') : $('hand');
        const jobs = [0, 1, 2, 3, 4].map((i) => move(flyer(Cards.back, w), { x: from.x + (i - 2) * (tp ? 8 : w * 0.6), y: from.y }, c, w, 340, { delay: i * 40, s0: tp ? 0.62 : 1 }));
        for (const k of box.children) k.style.visibility = 'hidden';
        return Promise.all(jobs);
      });
      await Promise.all(back);
      $('fx').replaceChildren();
      Klang.play('mischen');
      await shuffleAnim(c, w, 2);
      await dealAnim(e.packets, next, c, w);
      break;
    }
    case 'auflegen':
      moment(`<div class="gross drei"><b>Alle drei!</b><div class="reihe">${e.cards.map((c) => Cards.svg(c)).join('')}</div><span>${esc(who)} ${du ? 'hast' : 'hat'} ${kritListe(e.cards)}</span></div>`, 2900);
      await wait(2900); break;
    case 'throwIn': toast(`${who} schmeißt hin`, 1600); await wait(1100); break;
    case 'schlag': toast(`${who} ${du ? 'sagst' : 'sagt'}: ${Cards.RANK[e.rank]}`); await wait(500); break;
    case 'trumpf': toast(`${who} ${du ? 'sagst' : 'sagt'}: ${Cards.SUIT[e.suit]}`); await wait(500); break;
    case 'decide': toast(e.play ? `${who} ${du ? 'sagst' : 'sagt'}: Wir spielen` : `${who} ${du ? 'gehst' : 'geht'}`); await wait(500); break;
    case 'raise': Klang.play('bieten'); toast(`${who} ${du ? 'bietest' : 'bietet'} ${e.value}`); break;
    case 'hold': Klang.play('halten'); toast(`${who} ${du ? 'hältst' : 'hält'}, zählt ${e.value}`); break;
    case 'fold': toast(`${who} ${du ? 'gehst' : 'geht'}`); await wait(900); break;
    case 'play': {
      const w = cw(), slot = rect(document.querySelector('.slot.p' + pos));
      let from = handSpot(pos);
      if (du) { const c = $('hand').querySelector(`[data-card="${e.card}"]`); if (c) { from = mid(rect(c)); c.style.visibility = 'hidden'; } }
      else { const b = $('seat' + pos).querySelector('.backs>div:last-child'); if (b) b.style.visibility = 'hidden'; }
      const rot = [2, -5, -3, 6][pos], base = document.querySelector('.slot.p' + pos);
      const o = $('center').getBoundingClientRect(), shift = [[.42, .09], [-1.25, .03], [-.42, -.09], [1.25, -.02]][pos];
      const to = base.children.length ? mid(slot) : { x: o.left + o.width / 2 + shift[0] * w, y: o.top + o.height / 2 + shift[1] * w * 1.765 };
      await move(flyer(Cards.svg(e.card), w), from, to, w, 380, { s0: pos ? 0.62 : 1, r1: rot });
      Klang.play('karte');
      if (istKrit(e.card, next.game)) {
        const spitz = Cards.spitzname(e.card);
        $('toast').classList.remove('on'); // eine Ansage auf einmal
        if (e.card === 'HK') moment(`<div class="gross max">${Cards.svg('HK')}<b>${spitz || 'Der Max'}${spitz ? '' : '!'}</b>${spitz ? '<span>wurde gespielt!</span>' : ''}</div>`);
        else if (spitz) toast(`${spitz} wurde gespielt!`, 1700);
      }
      if (e.oder) toast('Trumpf oder Kritisch!', 1900);
      break;
    }
    case 'collect': {
      const w = cw(), to = handSpot(pos);
      Klang.play('stich');
      await Promise.all([...document.querySelectorAll('.slot')].filter((s) => s.children.length).map((s) => {
        const f = flyer(s.innerHTML, w), from = mid(rect(s)); s.replaceChildren();
        return move(f, from, to, w, 420, { s1: 0.35, fade: true });
      }));
      break;
    }
  }
}
