'use strict';
/*
 * ZENTRALE STELLE für das Stich-Ansage-Spiel: Name, Karten, Bedienen, Stichgewinn, Punkte und einstellbare Regeln.
 * Server und Browser lesen dieselbe Datei. Der Ablauf einer Partie steht in stiche/engine.js.
 */
(function (root) {
  // So heißt das Spiel überall auf der Seite. Zum Umbenennen nur diese eine Zeile ändern.
  const NAME = 'Wizard';

  /* Eigene Figuren, in der Reihenfolge von img/stiche-figuren.webp (8 x 5). */
  const FIGUREN = [
    { id: 'w1', name: 'Alter Magier' }, { id: 'w2', name: 'Blumenfee' }, { id: 'w3', name: 'Bärenkönig' }, { id: 'w4', name: 'Goldritter' },
    { id: 'w5', name: 'Schelm' }, { id: 'w6', name: 'Schattendieb' }, { id: 'w7', name: 'Kriegerin' }, { id: 'w8', name: 'Hexenmeister' },
    { id: 'w9', name: 'Eisprinzessin' }, { id: 'w10', name: 'Meereskönig' }, { id: 'w11', name: 'Wasserdrache' }, { id: 'w12', name: 'Meerjungfrau' },
    { id: 'w13', name: 'Krakenkapitän' }, { id: 'w14', name: 'Geisterschiff' }, { id: 'w15', name: 'Frostkönig' }, { id: 'w16', name: 'Schneewolf' },
    { id: 'w17', name: 'Druide' }, { id: 'w18', name: 'Waldläufer' }, { id: 'w19', name: 'Baumhüter' }, { id: 'w20', name: 'Waldnymphe' },
    { id: 'w21', name: 'Pilzling' }, { id: 'w22', name: 'Geisterhirsch' }, { id: 'w23', name: 'Steingolem' }, { id: 'w24', name: 'Waldeule' },
    { id: 'w25', name: 'Feuerdrache' }, { id: 'w26', name: 'Flammenhexe' }, { id: 'w27', name: 'Lavaritter' }, { id: 'w28', name: 'Minotaurus' },
    { id: 'w29', name: 'Phönix' }, { id: 'w30', name: 'Blutmagierin' }, { id: 'w31', name: 'Lavariese' }, { id: 'w32', name: 'Höllenhund' },
    { id: 'w33', name: 'Frostmagier' }, { id: 'w34', name: 'Traumweber' }, { id: 'w35', name: 'Knochenkönig' }, { id: 'w36', name: 'Pestdoktor' },
    { id: 'w37', name: 'Pandamönch' }, { id: 'w38', name: 'Fuchsdieb' }, { id: 'w39', name: 'Drachenmagier' }, { id: 'w40', name: 'Sternenseher' },
  ];

  /* Karten: R1 bis R13, ebenso B, G und Y, dazu Z1 bis Z4 (Zauberer) und N1 bis N4 (Narren) */
  const FARBEN = ['R', 'B', 'G', 'Y'];
  const FARBNAME = { R: 'Rot', B: 'Blau', G: 'Grün', Y: 'Gelb' };
  const DECK = [...FARBEN.flatMap((f) => Array.from({ length: 13 }, (_, i) => f + (i + 1))), ...['Z', 'N'].flatMap((a) => [1, 2, 3, 4].map((i) => a + i))];
  const art = (c) => c[0];                       // 'R', 'B', 'G', 'Y', 'Z' oder 'N'
  const wert = (c) => Number(c.slice(1));
  const istZahl = (c) => c[0] !== 'Z' && c[0] !== 'N';

  /* Der erste Wert ist jeweils der Standard. */
  const SCHALTER = [
    { id: 'ansage', name: 'Ansage', werte: [['offen', 'Offen der Reihe nach'], ['verdeckt', 'Verdeckt, alle gleichzeitig aufgedeckt'], ['geheim', 'Geheim bis zum Rundenende']] },
    { id: 'eins', name: 'Plus/minus Eins', werte: [[true, 'An'], [false, 'Aus']] },
    { id: 'hellsehen', name: 'Hellsehen in Runde 1', werte: [[true, 'An'], [false, 'Aus']] },
    { id: 'laenge', name: 'Länge', werte: [['alle', 'Alle Runden'], ['kurz', 'Kurz, nur 8 Runden']] },
  ];
  const STANDARD = Object.fromEntries(SCHALTER.map((s) => [s.id, s.werte[0][0]]));
  /** Nimmt nur bekannte Werte an, alles andere wird zum Standard. Plus/minus Eins gibt es nur bei offener Ansage. */
  function pruefen(x) {
    const r = Object.fromEntries(SCHALTER.map((s) => [s.id, x && s.werte.some(([w]) => w === x[s.id]) ? x[s.id] : s.werte[0][0]]));
    if (r.ansage !== 'offen') r.eins = false;
    return r;
  }

  const runden = (spieler, regeln = STANDARD) => (regeln.laenge === 'kurz' ? Math.min(8, 60 / spieler) : 60 / spieler);

  /** Welche Farbe muss bedient werden? null: frei. stich: Karten in der Reihenfolge, in der sie liegen. */
  function angespielt(stich) {
    const erste = stich.find((c) => c[0] !== 'N'); // Narren legen nichts fest
    return erste && istZahl(erste) ? erste[0] : null; // ein Zauberer vor der ersten Farbe lässt den Stich frei
  }
  /** Welche Karten der Hand dürfen in diesen Stich? */
  function erlaubt(hand, stich) {
    const f = angespielt(stich);
    return f && hand.some((c) => c[0] === f) ? hand.filter((c) => c[0] === f || !istZahl(c)) : hand.slice();
  }
  /** Schlägt Karte neu die bisher beste Karte? */
  function sticht(neu, beste, trumpf) {
    if (beste[0] === 'Z') return false;                     // der erste Zauberer gewinnt
    if (neu[0] === 'Z') return true;
    if (neu[0] === 'N') return false;                       // nur Narren: der erste gewinnt
    if (beste[0] === 'N') return true;
    if (neu[0] === beste[0]) return wert(neu) > wert(beste);
    return neu[0] === trumpf;
  }
  /** Stelle der Gewinnerkarte im Stich */
  const gewinner = (stich, trumpf) => stich.reduce((b, c, i) => (i && sticht(c, stich[b], trumpf) ? i : b), 0);

  const punkte = (ansage, stiche) => (ansage === stiche ? 20 + 10 * stiche : -10 * Math.abs(ansage - stiche));

  /** Bei Plus/minus Eins: welche Zahl darf der Letzte nicht sagen? null: keine. */
  function verboten(ansagen, karten, regeln) {
    if (!regeln.eins || ansagen.filter((a) => a == null).length !== 1) return null;
    const rest = karten - ansagen.reduce((s, a) => s + (a ?? 0), 0);
    return rest >= 0 ? rest : null;
  }

  const name = (c) => (c[0] === 'Z' ? 'Zauberer' : c[0] === 'N' ? 'Narr' : `${FARBNAME[c[0]]} ${wert(c)}`);
  const DATEI = { R: 'rot', B: 'blau', G: 'gruen', Y: 'gelb', Z: 'zauberer', N: 'narr' };
  /** Dateiname des Kartenbilds ohne Endung, zum Beispiel rot-7 */
  const datei = (c) => `${DATEI[c[0]]}-${c.slice(1)}`;

  const api = { FIGUREN, NAME, FARBEN, FARBNAME, DECK, SCHALTER, STANDARD, MIN: 3, MAX: 6, art, wert, istZahl, pruefen, runden, angespielt, erlaubt, sticht, gewinner, punkte, verboten, name, datei };
  if (typeof module !== 'undefined') module.exports = api; else root.WREGELN = api;
})(this);
