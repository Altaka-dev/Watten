'use strict';
/*
 * Spieleabend: welche Spiele es gibt, für wie viele Leute sie gehen und wie die Punkte zusammengezählt werden.
 * Server und Browser benutzen dieselbe Datei.
 */
(function (root) {
  const W = typeof module === 'object' && module.exports ? require('./stiche-regeln') : root.WREGELN;
  const MAX = 8;
  const SPIELE = [
    { id: 'watten', name: 'Watten', passt: (n) => n === 2 || n === 4, leute: 'zu zweit oder zu viert' },
    { id: 'schwimmen', name: 'Schwimmen', passt: (n) => n >= 2 && n <= 8, leute: 'zu zweit bis zu acht' },
    { id: 'stiche', name: W.NAME, passt: (n) => n >= 3 && n <= 6, leute: 'zu dritt bis zu sechst' },
    { id: 'schafkopf', name: 'Schafkopf', passt: (n) => n === 4, leute: 'zu viert' },
  ];
  /* Einstellungen vor dem Start. Der erste Wert ist voreingestellt. */
  const SCHALTER = [
    { id: 'runden', name: 'Wie oft jedes Spiel?', werte: [[1, 'Einmal'], [2, 'Zweimal'], [3, 'Dreimal']] },
    { id: 'watten', spiel: 'watten', name: 'Watten geht über', werte: [[1, 'Eine Partie'], [2, '2 Bummerl']] },
    { id: 'stiche', spiel: 'stiche', name: `${W.NAME} geht über`, werte: [['kurz', '8 Runden'], ['alle', 'Alle Runden']] },
    { id: 'schafkopf', spiel: 'schafkopf', name: 'Schafkopf geht über', werte: [[8, '8 Spiele'], [16, '16 Spiele']] },
  ];
  const STANDARD = { spiele: SPIELE.map((s) => s.id), ...Object.fromEntries(SCHALTER.map((s) => [s.id, s.werte[0][0]])) };
  function pruefen(x) {
    const r = {}, w = x && typeof x === 'object' ? x : {};
    r.spiele = Array.isArray(w.spiele) ? SPIELE.map((s) => s.id).filter((id) => w.spiele.includes(id)) : STANDARD.spiele.slice();
    for (const s of SCHALTER) r[s.id] = s.werte.some(([v]) => v === w[s.id]) ? w[s.id] : s.werte[0][0];
    return r;
  }
  const spiel = (id) => SPIELE.find((s) => s.id === id);
  /** Alle gewählten Spiele nacheinander, bei mehreren Durchgängen wieder von vorn. */
  const plan = (wahl) => Array.from({ length: wahl.runden }, () => wahl.spiele).flat();
  /** Welche gewählten Spiele gehen mit so vielen Leuten nicht? */
  const passtNicht = (wahl, n) => wahl.spiele.map(spiel).filter((s) => !s.passt(n));

  /** Platz je Spieler aus einer Rangliste von Werten (größer ist besser). Gleichstand teilt sich den Platz. */
  const plaetze = (werte) => werte.map((w) => 1 + werte.filter((x) => x > w).length);
  /** Der Erste bekommt 3 Punkte, der Zweite 2, der Dritte 1. Wer Letzter ist, bekommt nichts. */
  function punkte(platz) {
    const letzter = Math.max(...platz);
    return platz.map((p) => (p === 1 ? 3 : p === letzter ? 0 : Math.max(0, 4 - p)));
  }
  const stand = (ergebnisse, n) => Array.from({ length: n }, (_, i) => ergebnisse.reduce((s, e) => s + e.punkte[i], 0));
  /** Wer sitzt wo? Beim Watten zu viert wechseln die Partner bei jedem Mal, gegenüber spielt zusammen. */
  function sitzordnung(id, n, schonGespielt) {
    if (id === 'watten' && n === 4) return [[0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3]][schonGespielt % 3];
    return Array.from({ length: n }, (_, i) => i);
  }

  const api = { MAX, SPIELE, SCHALTER, STANDARD, pruefen, spiel, plan, passtNicht, plaetze, punkte, stand, sitzordnung };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.AREGELN = api;
})(this);
