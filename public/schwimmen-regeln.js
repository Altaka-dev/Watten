'use strict';
/*
 * ZENTRALE STELLE für die Regeln von Schwimmen: Kartenwerte, Punkte und einstellbare Regeln.
 * Server und Browser lesen dieselbe Datei. Der Ablauf einer Partie steht in schwimmen/engine.js.
 */
(function (root) {
  const FARBEN = ['E', 'G', 'H', 'S'];                            // Eichel, Laub, Herz, Schell: auch die Rangfolge bei Gleichstand
  const WERT = { 7: 7, 8: 8, 9: 9, X: 10, U: 10, O: 10, K: 10, A: 11 };
  const DECK = FARBEN.flatMap((f) => Object.keys(WERT).map((w) => f + w));
  const FEUER = 100;                                               // zählt mehr als alles andere

  /* Der erste Wert ist jeweils der Standard. */
  const SCHALTER = [
    { id: 'leben', name: 'Leben', werte: [[3, '3 Leben'], [2, '2 Leben'], [5, '5 Leben']] },
    { id: 'klopfen', name: 'Klopfen', werte: [['statt', 'Nur anstelle eines Zuges'], ['danach', 'Auch nach dem Tauschen oder Schieben']] },
    { id: 'ersteRunde', name: 'Klopfen in der ersten Runde', werte: [[false, 'Verboten'], [true, 'Erlaubt']] },
    { id: 'feuer', name: 'Feuer (drei Säue)', werte: [[true, 'An'], [false, 'Aus, zählt 30,5']] },
    { id: 'gleich', name: 'Gleichstand ganz unten', werte: [['alle', 'Alle verlieren'], ['farbe', 'Die Farbe entscheidet']] },
  ];
  const STANDARD = Object.fromEntries(SCHALTER.map((s) => [s.id, s.werte[0][0]]));
  /** Nimmt nur bekannte Werte an, alles andere wird zum Standard. */
  const pruefen = (x) => Object.fromEntries(SCHALTER.map((s) => [s.id, x && s.werte.some(([w]) => w === x[s.id]) ? x[s.id] : s.werte[0][0]]));

  /** Wert einer Hand: { punkte, farbe, art }. art: 'farbe', 'drei', '31' oder 'feuer'. farbe ist bei drei Gleichen null. */
  function werten(hand, regeln = STANDARD) {
    if (hand.length === 3 && hand.every((c) => c[1] === hand[0][1])) {
      return hand[0][1] === 'A' && regeln.feuer ? { punkte: FEUER, farbe: null, art: 'feuer' } : { punkte: 30.5, farbe: null, art: 'drei' };
    }
    let best = { punkte: 0, farbe: null };
    for (const f of FARBEN) { // bei gleicher Summe zählt die höhere Farbe, sie kommt zuerst
      const punkte = hand.reduce((s, c) => s + (c[0] === f ? WERT[c[1]] : 0), 0);
      if (punkte > best.punkte) best = { punkte, farbe: f };
    }
    return { ...best, art: best.punkte === 31 ? '31' : 'farbe' };
  }
  const sofort = (hand, regeln) => ['31', 'feuer'].includes(werten(hand, regeln).art);
  const text = (w) => (w.art === 'feuer' ? 'Feuer' : String(w.punkte).replace('.', ','));

  /** Wer hat die schlechteste Hand? haende: [{ seat, wert }] */
  function verlierer(haende, regeln) {
    const min = Math.min(...haende.map((h) => h.wert.punkte));
    let unten = haende.filter((h) => h.wert.punkte === min);
    // Drei Gleiche haben keine Farbe, dort verlieren weiterhin alle Betroffenen
    if (regeln.gleich === 'farbe' && unten.length > 1 && unten.every((h) => h.wert.farbe)) {
      const rang = Math.max(...unten.map((h) => FARBEN.indexOf(h.wert.farbe)));
      unten = unten.filter((h) => FARBEN.indexOf(h.wert.farbe) === rang);
    }
    return unten.map((h) => h.seat);
  }

  const api = { FARBEN, WERT, DECK, FEUER, SCHALTER, STANDARD, MIN: 2, MAX: 8, pruefen, werten, sofort, text, verlierer };
  if (typeof module !== 'undefined') module.exports = api; else root.SREGELN = api;
})(this);
