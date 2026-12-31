'use strict';
/* Startseite: Karten in den Kacheln, Einstellungen und App aufs Handy. Das Konto steht in konto.js. */
/* ---------- Kategorien: erst die Gruppe, dann das Spiel ---------- */
if (WREGELN.NAME !== 'Wizard') { const b = document.createElement('strong'); b.className = 'name'; b.textContent = WREGELN.NAME; document.querySelector('.k-stiche .name').replaceWith(b); } // umbenannt: Schrift statt Bild
else document.querySelector('.k-stiche .name').alt = WREGELN.NAME;
const gruppen = [...document.querySelectorAll('.gruppe')], neuEl = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
for (const s of gruppen) {
  const { gruppe, name, knopf } = s.dataset, a = neuEl('a', `kachel g-${gruppe}`), bild = neuEl('img', 'gbild'), k = neuEl('span', 'spielen', knopf);
  bild.src = `img/start-gruppe-${gruppe}.webp`; bild.width = 792; bild.height = 568; bild.alt = ''; k.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>');
  a.href = '#' + gruppe; a.setAttribute('aria-label', `${name}: ${[...s.querySelectorAll('.name')].map((n) => n.alt || n.textContent).join(', ')}`); a.append(bild, k);
  $('gruppen').append(a);
  s.querySelector('.kacheln').dataset.n = s.querySelectorAll('.kachel').length;
}
$('gruppen').dataset.n = gruppen.length;
let vonStart = false; // dann führt „Zurück“ wirklich zurück, sonst einfach zur ersten Seite
function zeigGruppe() {
  const offen = gruppen.find((s) => '#' + s.dataset.gruppe === location.hash);
  for (const s of gruppen) s.hidden = s !== offen;
  $('gruppen').hidden = document.querySelector('.unten').hidden = !!offen; document.body.classList.toggle('drin', !!offen);
  scrollTo(0, 0);
}
addEventListener('hashchange', zeigGruppe); zeigGruppe();
$('gruppen').addEventListener('click', () => { vonStart = true; });
for (const z of document.querySelectorAll('.zurueck')) z.onclick = (e) => { e.preventDefault(); if (vonStart) { vonStart = false; history.back(); } else location.hash = ''; };

/* Dieselben Karten wie im Spiel, auch das gewählte Kartendesign */
const fuelle = (auswahl, html) => { for (const f of document.querySelectorAll(auswahl)) f.innerHTML = f.dataset.karten.split(' ').map(html).join(''); };
fuelle('.karten:not(.eigen,.franz)', (c) => Cards.svg(c));
BJKarten.bereit.then(() => fuelle('.karten.franz', (c) => BJKarten.html(c)));
WKarten.bereit.then(() => fuelle('.karten.eigen', (c) => WKarten.html(c)));

/* ---------- Einstellungen ---------- */
let safeTap = !!lies('watten-vertippschutz');
function zeigEinst() {
  $('vol').value = Klang.mute ? 0 : Math.round(Klang.vol * 100); $('btn-mute').textContent = Klang.mute ? 'Ton an' : 'Ton aus';
  $('btn-safe').textContent = safeTap ? 'Vertippschutz ausschalten' : 'Vertippschutz einschalten';
}
$('btn-einst').onclick = () => { zeigEinst(); $('dlg-einst').showModal(); };
$('vol').oninput = () => { Klang.vol = $('vol').value / 100; $('btn-mute').textContent = 'Ton aus'; };
$('vol').onchange = () => Klang.play('karte');
$('btn-mute').onclick = () => { Klang.mute = !Klang.mute; zeigEinst(); Klang.play('karte'); };
$('btn-safe').onclick = () => { safeTap = !safeTap; merke('watten-vertippschutz', safeTap || null); zeigEinst(); };

/* ---------- Als App aufs Handy ---------- */
let anbieten = null;
const alsApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); anbieten = e; });
$('btn-app').hidden = alsApp;
$('btn-app').onclick = async () => {
  if (anbieten) { const a = anbieten; anbieten = null; a.prompt(); return; }
  $('dlg-einst').close(); $('dlg-app').showModal();
};

/* Der kostenlose Server schläft nach einer Viertelstunde ein. Kommt man zur offenen Startseite zurück, wird er gleich geweckt, nicht erst beim Antippen eines Spiels. */
let geweckt = Date.now();
function wecken() { if (document.hidden || Date.now() - geweckt < 5 * 60_000) return; geweckt = Date.now(); fetch('/healthz', { cache: 'no-store' }).catch(() => {}); }
document.addEventListener('visibilitychange', wecken); addEventListener('pageshow', wecken); addEventListener('focus', wecken); addEventListener('pointerdown', wecken, { passive: true });
