'use strict';
/*
 * Geräusche (Karten und Chips aus ton/karten/, der Rest im Browser erzeugt) und Hintergrundmusik (Dateien in ton/).
 * Welche Musik läuft, steht auf jeder Spielseite am Skript: <script src="klang.js" data-musik="wizard-1 wizard-2">.
 */
const Klang = (() => {
  let ctx = null, out = null, noise = null;
  const eigen = document.currentScript.dataset, LIEDER = (eigen.musik || '').split(' ').filter(Boolean), STIMMEN = (eigen.stimme || '').split(' ').filter(Boolean);
  let vol = 0.6, mute = false, mvol = 0.4, mmute = false;
  try { const s = JSON.parse(localStorage.getItem('watten-klang')); if (s) { vol = s.vol; mute = s.mute; mvol = s.mvol ?? mvol; mmute = s.mmute ?? mmute; } } catch { /* privat */ }
  const apply = () => { if (out) out.gain.value = mute ? 0 : vol; try { localStorage.setItem('watten-klang', JSON.stringify({ vol, mute, mvol, mmute })); } catch { /* privat */ } };

  function start() { // Browser erlauben Ton erst nach dem ersten Tippen
    if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    ctx = new A(); out = ctx.createGain(); out.connect(ctx.destination); apply();
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (const n of STIMMEN) lade(n).then((b) => { stimmen[n] = b; }).catch(() => {});
    for (const [n, k] of Object.entries(PROBEN)) if (LIEDER.length || n === 'karte') for (let i = 1; i <= k[1]; i++) datei(`karten/${k[0]}-${i}.wav?v=1`).then((b) => { (proben[n] ??= []).push(b); }).catch(() => {}); // fehlt eine Datei, klingt es wie früher
    musikStand();
  }

  /* ---------- Dateien und Hintergrundmusik ---------- */
  /* Name im Spiel: [Dateiname, Anzahl]. Gibt es mehrere, kommt jedes Mal eine andere. */
  const PROBEN = { karte: ['legen', 4], geben: ['geben', 8], mischen: ['mischen', 1], stich: ['stich', 4], abheben: ['abheben', 2], auffaechern: ['auffaechern', 2], bieten: ['bieten', 3], halten: ['halten', 3], punkte: ['punkte', 3] };
  const proben = {}, zuletzt = {};
  function probe(n) {
    const l = proben[n]; if (!l) return false;
    let i = Math.floor(Math.random() * l.length); if (l.length > 1 && i === zuletzt[n]) i = (i + 1) % l.length;
    zuletzt[n] = i; const s = ctx.createBufferSource(); s.buffer = l[i]; s.connect(out); s.start(); return true;
  }
  /** Aufgenommener Spruch. Ein neuer löst den alten ab, die Musik wird so lange leiser. Noch nicht geladen: dann das alte Geräusch. */
  function spruch(n) {
    const b = stimmen[n]; if (!b) return false;
    const t = ctx.currentTime, s = ctx.createBufferSource();
    if (stimmeLaeuft) try { stimmeLaeuft.stop(t); } catch { /* schon fertig */ }
    stimmeLaeuft = s; s.buffer = b; s.connect(out); s.start(t);
    if (mout && laeuft) { mout.gain.cancelScheduledValues(t); mout.gain.setTargetAtTime(mvol * mvol * 0.3, t, 0.06); setTimeout(() => { if (stimmeLaeuft === s) laut(0.4); }, b.duration * 1000); }
    return true;
  }
  const datei = (n) => fetch(`ton/${n}`).then((r) => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); }).then((a) => new Promise((ok, nein) => ctx.decodeAudioData(a, ok, nein)));
  const lade = (n) => datei(`${n}.mp3?v=2`);
  const BLENDE = 2.5;         // so viele Sekunden gehen zwei Stücke ineinander über
  const stimmen = {}; // aufgenommene Sprüche
  let stimmeLaeuft = null, mout = null, lied = 0, stelle = 0, jetzt = null, uhr = null, lauf = 0;
  const musikAn = () => LIEDER.length > 0 && !mmute && mvol > 0 && !document.hidden;
  const laut = (sek) => { if (mout) mout.gain.setTargetAtTime(mvol * mvol, ctx.currentTime, sek); }; // quadratisch, damit der Regler leise fein geht
  async function spiele(blende) {
    const nr = ++lauf, n = LIEDER[lied % LIEDER.length];
    let b; try { b = await lade(n); } catch { if (nr === lauf) uhr = setTimeout(() => { if (musikAn()) spiele(1); }, 20000); return; }
    if (nr !== lauf || !musikAn()) return;
    const s = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime + 0.02, rest = b.duration - stelle;
    s.buffer = b; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + blende);
    s.connect(g).connect(mout); s.start(t, stelle);
    jetzt = { s, g, t, ab: stelle };
    uhr = setTimeout(() => { aus(BLENDE); lied++; stelle = 0; spiele(BLENDE); }, Math.max(0.5, rest - BLENDE - 0.3) * 1000);
  }
  function aus(blende) {
    clearTimeout(uhr); lauf++;
    if (!jetzt) return;
    const { s, g } = jetzt, t = ctx.currentTime; jetzt = null;
    g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, blende / 4); s.stop(t + blende + 0.1);
  }
  /** Musik an, aus oder nur lauter und leiser, je nach Einstellung. Im Hintergrund macht sie Pause und läuft danach weiter. */
  let laeuft = false;
  function musikStand() {
    if (!ctx) return;
    if (!mout) { mout = ctx.createGain(); mout.gain.value = mvol * mvol; mout.connect(ctx.destination); }
    laut(0.05);
    if (musikAn() === laeuft) return;
    laeuft = !laeuft;
    if (laeuft) spiele(1.5);
    else { if (jetzt) stelle = Math.max(0, jetzt.ab + ctx.currentTime - jetzt.t) % jetzt.s.buffer.duration; aus(0.4); }
  }
  document.addEventListener('visibilitychange', () => musikStand());
  addEventListener('pointerdown', start, { capture: true });
  addEventListener('keydown', start, { capture: true });
  addEventListener('click', start, { capture: true });

  function burst(t, dur, freq, q, gain, type = 'bandpass') {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.8, dur + 0.02);
  }
  function tone(t, f0, f1, dur, gain, type = 'sine') {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  const S = {
    stups(t) { [0, 0.22].forEach((d) => { tone(t + d, 988, 985, 0.35, 0.5, 'triangle'); tone(t + d, 1480, 1476, 0.25, 0.2); }); },
    karte(t) { burst(t, 0.07, 2600, 0.8, 0.7); tone(t, 170, 70, 0.09, 0.5); },
    mischen(t) { for (let i = 0; i < 26; i++) burst(t + i * 0.042 + Math.random() * 0.012, 0.03, 3200 + Math.random() * 1800, 1.4, 0.2 + (i % 9) * 0.02); },
    klopfen(t) { for (const d of [0, 0.17]) { tone(t + d, 210, 95, 0.11, 0.9, 'triangle'); burst(t + d, 0.05, 900, 1.2, 0.6); } },
    bieten(t) { S.klopfen(t); },
    stich(t) { [523, 659, 784].forEach((f, i) => tone(t + i * 0.075, f, f * 0.998, 0.38, 0.26, 'triangle')); },
    wasser(t) { burst(t, 0.9, 700, 0.5, 0.5, 'lowpass'); for (let i = 0; i < 7; i++) tone(t + 0.15 + i * 0.13, 260 + Math.random() * 200, 620 + Math.random() * 300, 0.09, 0.28); },
    feuer(t) { burst(t, 1.1, 420, 0.4, 0.8, 'lowpass'); for (let i = 0; i < 14; i++) burst(t + Math.random() * 1.1, 0.03, 1800 + Math.random() * 2600, 2, 0.5); tone(t, 90, 45, 0.6, 0.7); },
    zauber(t) { [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(t + i * 0.06, f, f * 1.01, 0.4, 0.2, 'triangle')); burst(t, 0.5, 6000, 1.5, 0.15); },
    zauberer(t) { S.zauber(t); },
    narr(t) { tone(t, 520, 390, 0.14, 0.35, 'triangle'); tone(t + 0.15, 440, 260, 0.24, 0.35, 'triangle'); [0, 0.07, 0.16].forEach((d) => tone(t + d, 2600, 2550, 0.12, 0.1)); },
    treffer(t) { [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.09, f, f, 0.45, 0.28, 'triangle')); },
    gross(t) { tone(t, 120, 48, 0.4, 0.9); burst(t, 0.25, 500, 0.6, 0.6, 'lowpass'); [392, 523, 659].forEach((f) => tone(t + 0.08, f, f, 0.7, 0.16, 'triangle')); },
  };
  const api = {
    play(n, auchVerdeckt) { if (!ctx || mute || (document.hidden && !auchVerdeckt) || ctx.state !== 'running') return; try { if (!spruch(n) && !probe(n) && S[n]) S[n](ctx.currentTime + 0.005); } catch { /* egal */ } },
    get vol() { return vol; }, set vol(v) { vol = v; if (v > 0) mute = false; apply(); },
    get mute() { return mute; }, set mute(m) { mute = m; apply(); },
    get mvol() { return mvol; }, set mvol(v) { mvol = v; if (v > 0) mmute = false; apply(); musikStand(); },
    get mmute() { return mmute; }, set mmute(m) { mmute = m; if (!m && mvol === 0) mvol = 0.4; apply(); musikStand(); },
    get musik() { return { laeuft, lied: LIEDER[lied % LIEDER.length] || null, spielt: !!jetzt, stimmen: Object.keys(stimmen), pegel: mout ? mout.gain.value : 0 }; },
    get state() { return ctx ? ctx.state : 'aus'; },
  };

  /* ---------- Bedienung: Regler im Menü und Knopf auf Startseite und Lobby ---------- */
  const NOTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/><path class="strich" d="M3 3l18 18"/></svg>';
  document.addEventListener('DOMContentLoaded', () => {
    const reihe = document.querySelector('.volrow'); if (!reihe) return;
    document.querySelector('label[for="vol"]').textContent = 'Geräusche';
    const l = document.createElement('label'), r = document.createElement('div'), v = document.createElement('input'), b = document.createElement('button');
    l.htmlFor = 'mvol'; l.textContent = 'Musik'; r.className = 'row volrow'; v.type = 'range'; v.id = 'mvol'; v.min = 0; v.max = 100; b.id = 'btn-mmute'; b.type = 'button'; b.className = 'btn';
    r.append(v, b); reihe.after(l, r);
    const k = LIEDER.length ? document.createElement('button') : null;
    if (k) { k.id = 'btn-musik'; k.type = 'button'; k.innerHTML = NOTE; document.body.append(k); }
    const zeig = () => {
      v.value = mmute ? 0 : Math.round(mvol * 100); b.textContent = mmute || !mvol ? 'Musik an' : 'Musik aus';
      if (k) { k.classList.toggle('aus', mmute || !mvol); k.setAttribute('aria-label', mmute || !mvol ? 'Musik einschalten' : 'Musik ausschalten'); }
    };
    v.oninput = () => { api.mvol = v.value / 100; const w = v.value; zeig(); v.value = w; };
    b.onclick = () => { api.mmute = !(mmute || !mvol); zeig(); };
    if (k) k.onclick = b.onclick;
    zeig();
  });
  return api;
})();
