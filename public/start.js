'use strict';
/* Startseite: Karten in den Kacheln, Einstellungen und App aufs Handy. Das Konto steht in konto.js. */
/* Dieselben Karten wie im Spiel, auch das gewählte Kartendesign */
for (const f of document.querySelectorAll('.karten:not(.eigen,.franz)')) f.innerHTML = f.dataset.karten.split(' ').map((c) => Cards.svg(c)).join('');
const franz = document.querySelector('.karten.franz');
BJKarten.bereit.then(() => { franz.innerHTML = franz.dataset.karten.split(' ').map((c) => BJKarten.html(c)).join(''); });
WKarten.bereit.then(() => { const f = document.querySelector('.karten.eigen'); f.innerHTML = f.dataset.karten.split(' ').map((c) => WKarten.html(c)).join(''); });
document.querySelector('.k-stiche .name').alt = WREGELN.NAME;
if (WREGELN.NAME !== 'Wizard') { const b = document.createElement('strong'); b.className = 'name'; b.textContent = WREGELN.NAME; document.querySelector('.k-stiche .name').replaceWith(b); } // umbenannt: Schrift statt Bild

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
