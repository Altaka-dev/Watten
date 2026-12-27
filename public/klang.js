'use strict';
/* Geräusche, komplett im Browser erzeugt (keine Dateien). */
const Klang = (() => {
  let ctx = null, out = null, noise = null;
  let vol = 0.6, mute = false;
  try { const s = JSON.parse(localStorage.getItem('watten-klang')); if (s) { vol = s.vol; mute = s.mute; } } catch { /* privat */ }
  const apply = () => { if (out) out.gain.value = mute ? 0 : vol; try { localStorage.setItem('watten-klang', JSON.stringify({ vol, mute })); } catch { /* privat */ } };

  function start() { // Browser erlauben Ton erst nach dem ersten Tippen
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    ctx = new A(); out = ctx.createGain(); out.connect(ctx.destination); apply();
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  addEventListener('pointerdown', start, { capture: true });
  addEventListener('keydown', start, { capture: true });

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
    stich(t) { [523, 659, 784].forEach((f, i) => tone(t + i * 0.075, f, f * 0.998, 0.38, 0.26, 'triangle')); },
    wasser(t) { burst(t, 0.9, 700, 0.5, 0.5, 'lowpass'); for (let i = 0; i < 7; i++) tone(t + 0.15 + i * 0.13, 260 + Math.random() * 200, 620 + Math.random() * 300, 0.09, 0.28); },
    feuer(t) { burst(t, 1.1, 420, 0.4, 0.8, 'lowpass'); for (let i = 0; i < 14; i++) burst(t + Math.random() * 1.1, 0.03, 1800 + Math.random() * 2600, 2, 0.5); tone(t, 90, 45, 0.6, 0.7); },
    gross(t) { tone(t, 120, 48, 0.4, 0.9); burst(t, 0.25, 500, 0.6, 0.6, 'lowpass'); [392, 523, 659].forEach((f) => tone(t + 0.08, f, f, 0.7, 0.16, 'triangle')); },
  };
  return {
    play(n, auchVerdeckt) { if (!ctx || mute || (document.hidden && !auchVerdeckt) || ctx.state !== 'running') return; try { S[n](ctx.currentTime + 0.005); } catch { /* egal */ } },
    get vol() { return vol; }, set vol(v) { vol = v; if (v > 0) mute = false; apply(); },
    get mute() { return mute; }, set mute(m) { mute = m; apply(); },
    get state() { return ctx ? ctx.state : 'aus'; },
  };
})();
