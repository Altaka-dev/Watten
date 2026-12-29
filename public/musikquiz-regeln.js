'use strict';
/* ZENTRALE STELLE fürs Musikquiz: Auswahl, Zeiten und Punkte. Server und Browser lesen dieselbe Datei. */
(function (root) {
  const Q = {
    NAME: 'Musikquiz',
    MAX: 12,                       // so viele können mitspielen
    JAHRZEHNTE: [1970, 1980, 1990, 2000, 2010, 2020],
    GENRES: { pop: 'Pop', rock: 'Rock', hiphop: 'Hip-Hop', deutschrap: 'Deutschrap', deutsch: 'Deutsch', dance: 'Dance', party: 'Party und Wiesn' },
    MODI: { wahl: 'Vier Antworten', jahr: 'Jahr schätzen' },
    ANZAHL: [5, 10, 15, 20],       // Lieder pro Spiel
    ZEIT: [10, 15, 20],            // Sekunden zum Raten
    MINDESTENS: 5,                 // so viele Lieder braucht eine Auswahl
    AUFLOESUNG: 8,                 // Sekunden bis zum nächsten Lied
    JAHR_VON: 1965, JAHR_BIS: 2026,
    STANDARD: { jahrzehnte: [], genres: [], modus: 'wahl', anzahl: 10, zeit: 15 }, // leere Auswahl heißt: alle

    /** Macht aus beliebigen Angaben gültige Einstellungen. */
    pruefen(x) {
      const o = x && typeof x === 'object' ? x : {}, S = Q.STANDARD, aus = (v, liste, d) => (liste.includes(v) ? v : d);
      const teil = (v, liste) => (Array.isArray(v) ? liste.filter((e) => v.includes(e)) : []);
      return {
        jahrzehnte: teil(o.jahrzehnte, Q.JAHRZEHNTE), genres: teil(o.genres, Object.keys(Q.GENRES)),
        modus: aus(o.modus, Object.keys(Q.MODI), S.modus), anzahl: aus(o.anzahl, Q.ANZAHL, S.anzahl), zeit: aus(o.zeit, Q.ZEIT, S.zeit),
      };
    },
    passt(lied, r) {
      return (!r.jahrzehnte.length || r.jahrzehnte.includes(Math.floor(lied.jahr / 10) * 10)) && (!r.genres.length || lied.genres.some((g) => r.genres.includes(g)));
    },
    /** Richtige Antwort: 500 Punkte, dazu bis zu 500 fürs Tempo. rest: Anteil der Zeit, der noch übrig ist */
    punkteWahl(richtig, rest) { return richtig ? 500 + Math.round(Math.max(0, Math.min(1, rest)) * 50) * 10 : 0; },
    /** Je näher am Jahr, desto mehr. Tempo zählt hier nicht. */
    punkteJahr(daneben) { const d = Math.abs(daneben); return d === 0 ? 1000 : d === 1 ? 800 : d === 2 ? 650 : d === 3 ? 500 : d <= 5 ? 300 : d <= 10 ? 100 : 0; },
  };
  if (typeof module !== 'undefined') module.exports = Q; else root.QREGELN = Q;
})(typeof self !== 'undefined' ? self : this);
