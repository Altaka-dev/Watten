'use strict';
/* Konto mit Name und PIN für Startseite und Spieleabend. Gilt für alle Spiele. */
const $ = (id) => document.getElementById(id);
const lies = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const merke = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* privat */ } };
let toastUhr;
function toast(t, ms = 2500) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastUhr); toastUhr = setTimeout(() => $('toast').classList.remove('on'), ms); }

/* ---------- Konto ---------- */
let konto = lies('watten-konto');
function setKonto(k) { konto = k; merke('watten-konto', k); $('konto-name').textContent = k ? k.name : ''; $('btn-person').setAttribute('aria-label', k ? `Konto von ${k.name}` : 'Anmelden'); $('btn-person').classList.toggle('da', !!k); document.dispatchEvent(new Event('konto')); }
function frage(msg) {
  return new Promise((ok, nein) => {
    const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    const ende = (f, x) => { clearTimeout(t); s.onclose = null; s.close(); f(x); };
    const t = setTimeout(() => ende(nein, new Error('Der Server antwortet nicht. Probier es gleich noch einmal.')), 20000);
    let hallo = !!konto;
    s.onopen = () => { if (konto) s.send(JSON.stringify({ type: 'hallo', key: konto.key })); s.send(JSON.stringify(msg)); };
    s.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (hallo) { hallo = false; if (!m.gestoert && !m.name) { setKonto(null); $('dlg-konto').close(); toast('Du bist abgemeldet. Melde dich mit deiner PIN neu an.', 3500); } return; }
      if (m.type === 'error') ende(nein, new Error(m.message)); else ende(ok, m);
    };
    s.onclose = () => ende(nein, new Error('Keine Verbindung zum Server. Probier es gleich noch einmal.'));
  });
}
async function kontoFrage(form, msg, fertig) {
  const p = form.querySelector('.kmsg'), knoepfe = [...form.querySelectorAll('button')];
  p.textContent = ''; p.classList.remove('gut'); knoepfe.forEach((b) => { b.disabled = true; });
  try { const m = await frage({ type: 'konto', ...msg }); fertig(m, (t) => { p.textContent = t; p.classList.add('gut'); }); } catch (e) { p.textContent = e.message; }
  knoepfe.forEach((b) => { b.disabled = false; });
}
$('btn-person').onclick = () => {
  document.querySelectorAll('.kmsg').forEach((p) => { p.textContent = ''; });
  if (!konto) { $('lg-pin').value = ''; $('dlg-login').showModal(); return; }
  $('kt-name').value = konto.name; $('kt-alt').value = $('kt-neu').value = ''; $('dlg-konto').showModal();
};
$('form-login').addEventListener('submit', (e) => {
  e.preventDefault();
  const was = e.submitter ? e.submitter.value : 'anmelden';
  kontoFrage(e.target, { was, name: $('lg-name').value, pin: $('lg-pin').value }, (m) => { setKonto({ name: m.name, key: m.key }); $('lg-pin').value = ''; $('dlg-login').close(); toast(was === 'neu' ? 'Der Name gehört jetzt dir' : `Servus ${m.name}`); });
});
$('form-name').addEventListener('submit', (e) => { e.preventDefault(); kontoFrage(e.target, { was: 'name', name: $('kt-name').value }, (m, gut) => { setKonto({ ...konto, name: m.name }); $('kt-name').value = m.name; gut(`Du heißt jetzt ${m.name}.`); }); });
$('form-pin').addEventListener('submit', (e) => { e.preventDefault(); kontoFrage(e.target, { was: 'pin', alt: $('kt-alt').value, pin: $('kt-neu').value }, (m, gut) => { $('kt-alt').value = $('kt-neu').value = ''; gut('Die neue PIN gilt.'); }); });
$('btn-abmelden').onclick = () => { frage({ type: 'konto', was: 'abmelden' }).catch(() => {}); setKonto(null); $('dlg-konto').close(); };
document.querySelectorAll('dialog .zu').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
setKonto(konto);

