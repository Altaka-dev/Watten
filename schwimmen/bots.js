'use strict';
/*
 * Bots für Schwimmen. Sie bekommen nur, was ein Mensch an ihrem Platz auch sieht: eigene Hand, offene Mitte
 * und welche Karten andere offen aus der Mitte genommen haben (botView in engine.js).
 */
const R = require('../public/schwimmen-regeln');

const NAMES = ['Bot Xaver', 'Bot Zenzi', 'Bot Korbi', 'Bot Resi', 'Bot Girgl', 'Bot Vroni', 'Bot Sepp', 'Bot Burgi'];
// So viele Punkte reichen in der zweiten Runde ungefähr zum Klopfen, je nach Zahl der Mitspieler (durch Testpartien ermittelt)
const KLOPFEN = { 2: 25, 3: 24, 4: 22.8, 5: 22.2, 6: 21.8, 7: 21.4, 8: 21.2 };
const JE_RUNDE = 1.1;                 // Je länger es dauert, desto besser werden die Hände der andern
const streuung = (s) => (Math.random() + Math.random() - 1) * s;

const punkte = (hand, rules) => R.werten(hand, rules).punkte;

/** Wie gut ist die Hand und was kann noch daraus werden? Durchschnitt über die besseren der möglichen nächsten Karten. */
function aussicht(hand, rest, rules) {
  const jetzt = punkte(hand, rules);
  if (R.sofort(hand, rules)) return 200 + jetzt;
  const moeglich = rest.map((c) => Math.max(jetzt, ...[0, 1, 2].map((i) => Math.min(40, punkte(hand.map((x, k) => (k === i ? c : x)), rules))))).sort((a, b) => b - a);
  const top = moeglich.slice(0, Math.max(1, Math.ceil(moeglich.length / 3)));
  return 0.6 * jetzt + 0.4 * (top.reduce((a, b) => a + b, 0) / top.length);
}

/** Gefährlich liegt die Mitte, wenn sich der Nächste daraus mit bekannten Karten 31 oder drei Gleiche bauen kann. */
function geschenk(mitte, bekannt, rules) {
  if (bekannt.length < 2) return 0;
  let best = 0;
  for (const m of mitte) for (let i = 0; i < bekannt.length; i++) for (let j = i + 1; j < bekannt.length; j++) best = Math.max(best, punkte([bekannt[i], bekannt[j], m], rules));
  return best >= 31 ? 6 : best >= 30 ? 3 : 0;
}

function willKlopfen(v, memo, nachlass = 0) {
  const n = v.leben.filter((l) => l >= 0).length;
  // Jede Runde ein neuer, leicht anderer Entschluss: mal mutig, mal vorsichtig
  if (memo.runde !== v.runde) { memo.runde = v.runde; memo.mut = streuung(3); memo.zug = 0; }
  const schwelle = Math.min(28, KLOPFEN[n] + memo.mut + JE_RUNDE * Math.max(0, memo.zug - 2) + (v.leben[v.seat] === 0 ? 0.7 : 0)) - nachlass;
  // Zieht es sich, wird jeder Bot ungeduldig. Sonst könnten zwei gute Hände ewig aufeinander warten.
  return punkte(v.hand, v.rules) >= schwelle - 1.5 * Math.max(0, memo.zug - 8);
}

function decide(v, memo = {}) {
  if (v.phase === 'aufdecken') return v.leben[v.seat] >= 0 && !v.ready.includes(v.seat) ? { type: 'ready' } : null;
  if (v.turn !== v.seat) return null;
  if (v.phase === 'geber') {
    const paar = new Set(v.hand.map((c) => c[1])).size < 3;
    return { type: punkte(v.hand, v.rules) + (paar ? 2.5 : 0) + streuung(1.5) >= 18 ? 'behalten' : 'anderes' };
  }
  if (v.phase !== 'zug') return null;
  if (memo.runde !== v.runde) { memo.runde = v.runde; memo.mut = streuung(3); memo.zug = 0; }
  if (v.nach) return { type: v.klopfen && willKlopfen(v, memo) ? 'klopfen' : 'fertig' };
  memo.zug++;

  const gesehen = new Set([...v.hand, ...v.mitte, ...v.bekannt.flat()]);
  const rest = R.DECK.filter((c) => !gesehen.has(c));
  const letzter = v.geklopft != null;             // letzter Zug: nur noch die Punkte zählen
  let n = v.seat; do n = (n + 1) % v.n; while (v.leben[n] < 0);
  const wert = (hand, mitte) => (letzter ? punkte(hand, v.rules) : aussicht(hand, rest, v.rules) - (R.sofort(hand, v.rules) ? 0 : geschenk(mitte, v.bekannt[n], v.rules)));

  const wahl = v.schieben ? [{ a: { type: 'schieben' }, w: wert(v.hand, v.mitte) + 0.05 }] : [];
  for (const gib of v.hand) for (const nimm of v.mitte) {
    const hand = v.hand.map((c) => (c === gib ? nimm : c)), mitte = v.mitte.map((c) => (c === nimm ? gib : c));
    wahl.push({ a: { type: 'tauschen', gib, nimm }, w: wert(hand, mitte) });
  }
  wahl.push({ a: { type: 'alle' }, w: wert(v.mitte, v.hand) });
  if (!letzter) for (const x of wahl) if (x.w < 200) x.w += streuung(0.6); // nicht immer dasselbe
  wahl.sort((a, b) => b.w - a.w);
  const opfer = v.schieben ? 0 : Math.max(0, wert(v.hand, v.mitte) - wahl[0].w); // so viel kostet es, tauschen zu müssen
  if (letzter) {
    // Mitklopfen ist riskant: nur, wenn Tauschen die Hand verdirbt und sie vermutlich mit dem Ersten mithält
    const p = punkte(v.hand, v.rules);
    return v.klopfen && opfer > 0 && p >= 28 - Math.min(5, opfer * 0.6) + streuung(1) ? { type: 'klopfen' } : wahl[0].a;
  }
  // Klopfen statt ziehen, wenn die Hand reicht und kein Volltreffer daliegt. Wer nur noch verschlechtern könnte, klopft eher.
  if (v.klopfen && wahl[0].w < 200 && willKlopfen(v, memo, Math.min(5, opfer * 0.8))) return { type: 'klopfen' };
  return wahl[0].a;
}

module.exports = { decide, NAMES, KLOPFEN };
