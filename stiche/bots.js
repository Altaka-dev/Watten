'use strict';
/*
 * Bots für das Stich-Ansage-Spiel. Sie bekommen nur, was ein Mensch an ihrem Platz auch sieht (botView in engine.js).
 * Ansage: Stärke jeder Karte schätzen und zusammenzählen. Spiel: die Karte, nach der die Ansage am ehesten noch aufgeht.
 */
const R = require('../public/stiche-regeln');

/* Durch viele Testpartien eingestellt */
const P = { zauberer: 0.88, trumpfBasis: 0.21, trumpfHoch: 0.65, farbe: 1.19, stechen: 1.22, faktor: 0.99, versatz: -0.09, summe: 0.22, voll: 0.44, will: 0.6, wenig: 0.34 };
const streuung = (s) => (Math.random() + Math.random() - 1) * s;

/** Mit welcher Wahrscheinlichkeit hat jemand mit m Karten mindestens eine von k Karten, wenn u Karten unbekannt sind? */
const hat = (k, m, u) => (k <= 0 || m <= 0 ? 0 : 1 - Math.pow(Math.max(0, 1 - k / u), m));

/** Wie wahrscheinlich holt diese Karte irgendwann einen Stich? karten: Handkarten je Spieler */
function kraft(c, { trumpf, unbekannt, n, karten }) {
  if (c[0] === 'N') return 0;
  if (c[0] === 'Z') return P.zauberer;
  const u = unbekannt.length || 1, drueber = unbekannt.filter((x) => x[0] === c[0] && R.wert(x) > R.wert(c)).length;
  const gegner = n - 1, frei = 1 - hat(drueber, karten, u);
  if (c[0] === trumpf) return Math.min(P.zauberer, P.trumpfBasis * (1 - 1 / (karten + 1)) + P.trumpfHoch * Math.pow(frei, gegner * 0.75));
  // Andere Farben: niemand drüber, niemand sticht oder zaubert, und die Farbe muss überhaupt gespielt werden
  const inFarbe = unbekannt.filter((x) => x[0] === c[0]).length, truempfe = trumpf ? unbekannt.filter((x) => x[0] === trumpf).length : 0;
  const ohneFarbe = 1 - hat(inFarbe, karten, u), sticht = ohneFarbe * hat(truempfe, karten, u) * P.stechen + hat(unbekannt.filter((x) => x[0] === 'Z').length, karten, u) * 0.25;
  const angespielt = Math.min(1, 0.45 + karten * 0.09);
  return P.farbe * angespielt * Math.pow(frei, gegner) * Math.pow(Math.max(0, 1 - sticht), gegner);
}

const lage = (v, karten) => {
  const gesehen = new Set([...v.hand, ...v.gespielt, v.trumpfkarte, ...(v.andere || [])]);
  return { trumpf: v.trumpf, unbekannt: R.DECK.filter((c) => !gesehen.has(c)), n: v.n, karten };
};

/** Hellsehen: Alle andern Karten liegen offen. Für wie viele der möglichen eigenen Karten gewinnt man den Stich? */
function hellsehen(v) {
  const l = lage(v, 1), folge = Array.from({ length: v.n }, (_, k) => (v.geber + 1 + k) % v.n), ich = folge.indexOf(v.seat);
  return l.unbekannt.filter((c) => R.gewinner(folge.map((i) => (i === v.seat ? c : v.andere[i])), v.trumpf) === ich).length / l.unbekannt.length;
}

function ansage(v) {
  const l = lage(v, v.runde);
  let e = v.blind ? hellsehen(v) : v.hand.reduce((s, c) => s + kraft(c, l), 0) * P.faktor + P.versatz
    + P.voll * ((v.n * v.runde) / 60) ** 2 * (v.runde / v.n); // sind fast alle Karten verteilt, gewinnen auch mittlere Karten Stiche
  // Haben die andern schon viel angesagt, wird es enger, bei wenig bleibt mehr übrig
  const da = v.ansagen.filter((a, i) => a != null && i !== v.seat);
  if (da.length && !v.blind) e -= P.summe * (da.reduce((a, b) => a + b, 0) - (v.runde * da.length) / v.n);
  if (!v.blind) e += streuung(0.25);
  const wahl = Array.from({ length: v.runde + 1 }, (_, i) => i).filter((i) => i !== v.verboten);
  return wahl.reduce((b, i) => (Math.abs(i - e) < Math.abs(b - e) ? i : b));
}

/** Wie wahrscheinlich gewinnt diese Karte den laufenden Stich? */
function gewinnt(c, v, l) {
  const liegt = v.stich.map((x) => x.karte), neu = [...liegt, c];
  if (R.gewinner(neu, v.trumpf) !== liegt.length) return 0;
  if (c[0] === 'Z') return 1;
  const farbe = R.angespielt(neu), u = l.unbekannt.length || 1;
  const zauberer = l.unbekannt.filter((x) => x[0] === 'Z').length, inFarbe = farbe ? l.unbekannt.filter((x) => x[0] === farbe).length : 0;
  const besser = l.unbekannt.filter((x) => x[0] !== 'Z' && R.sticht(x, c, v.trumpf)), bedient = besser.filter((x) => x[0] === farbe).length, sonst = besser.length - bedient;
  let p = 1;
  for (let k = 1; k < v.n - liegt.length; k++) {
    const i = (v.seat + k) % v.n, m = v.hand.length, a = v.ansagen[i]; // die nach mir haben noch so viele Karten wie ich jetzt
    const will = a == null ? P.will : a > v.stiche[i] ? 0.85 : P.wenig;       // braucht der noch Stiche?
    const ohne = farbe ? 1 - hat(inFarbe, m, u) : 1;
    p *= 1 - Math.min(0.97, will * (hat(bedient, m, u) + ohne * hat(sonst, m, u) * 0.9) + will * 0.7 * hat(zauberer, m, u));
  }
  return c[0] === 'N' ? p * 0.2 : p;
}

function spiele(v) {
  if (v.blind) return '?';
  const liegt = v.stich.map((x) => x.karte), moeglich = R.erlaubt(v.hand, liegt), l = lage(v, Math.max(1, v.hand.length - 1)), fehlt = v.ansagen[v.seat] - v.stiche[v.seat];
  const k = Object.fromEntries(v.hand.map((c) => [c, kraft(c, l)])), alles = v.hand.reduce((s, c) => s + k[c], 0), rest = v.hand.length - 1;
  // Abstand zur Ansage, wenn noch x Stiche fehlen und die übrigen Karten vermutlich e bringen
  const kosten = (x, e) => (x < 0 ? 4 - 4 * x + e : x > rest ? 4 + 4 * (x - rest) : (x - e) ** 2);
  let best = null;
  for (const c of moeglich) {
    const p = gewinnt(c, v, l), e = alles - k[c], w = p * kosten(fehlt - 1, e) + (1 - p) * kosten(fehlt, e) + Math.random() * 0.03;
    if (!best || w < best.w) best = { c, w };
  }
  return best.c;
}

function trumpfwahl(v) {
  const s = (f) => (v.blind ? -v.andere.filter((c) => c && c[0] === f).length : v.hand.filter((c) => c[0] === f).reduce((a, c) => a + 4 + R.wert(c), 0)) + Math.random();
  return R.FARBEN.map((f) => [s(f), f]).sort((a, b) => b[0] - a[0])[0][1];
}

function decide(v) {
  if (v.phase === 'rundenende') return v.ready.includes(v.seat) ? null : { type: 'ready' };
  if (v.phase === 'trumpfwahl') return v.turn === v.seat ? { type: 'trumpf', farbe: trumpfwahl(v) } : null;
  if (v.phase === 'ansage') return (v.rules.ansage === 'offen' ? v.turn === v.seat : !v.angesagt[v.seat]) ? { type: 'ansage', zahl: ansage(v) } : null;
  if (v.phase === 'spiel') return v.turn === v.seat ? { type: 'karte', karte: spiele(v) } : null;
  return null;
}

module.exports = { decide, P };
