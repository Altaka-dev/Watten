'use strict';
/* ZENTRALE STELLE fürs Musikquiz: Auswahl, Zeiten und Punkte. Server und Browser lesen dieselbe Datei. */
(function (root) {
  const Q = {
    NAME: 'Musikquiz',
    MAX: 12,                       // so viele können mitspielen
    JAHRZEHNTE: [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020],
    GENRES: { pop: 'Pop', rock: 'Rock', hiphop: 'Hip-Hop', deutschrap: 'Deutschrap', deutsch: 'Deutsch', dance: 'Dance', party: 'Party und Wiesn' },
    STUFEN: { hits: 'Nur Hits', gemischt: 'Gemischt', alles: 'Auch Unbekanntes' }, // Bekanntheit bis 1, 2 oder 3, siehe musikquiz/lieder.js
    MODI: { wahl: 'Vier Antworten', tippen: 'Selbst tippen', jahr: 'Jahr schätzen', zeitleiste: 'Zeitleiste im Team' },
    ANZAHL: [5, 10, 15, 20, 30],   // Lieder pro Spiel
    ZEIT: [10, 15, 20, 30],        // Sekunden zum Raten, länger als 30 Sekunden ist kein Ausschnitt
    MINDESTENS: 5,                 // so viele Lieder braucht eine Auswahl
    AUFLOESUNG: 8,                 // Sekunden bis zum nächsten Lied
    JAHR_VON: 1950, JAHR_BIS: 2026,
    // Selbst tippen
    TIPPEN: { beide: 'Titel und Interpret', titel: 'Nur Titel', interpret: 'Nur Interpret' },
    WERTUNG: { jeder: 'Jeder für sich', schnellster: 'Der Schnellste' },
    // Zeitleiste im Team
    TEAMS: [2, 3, 4], TEAMNAMEN: ['Blau', 'Rot', 'Grün', 'Gelb'],
    ZIEL: [5, 7, 10],              // so viele Karten braucht man zum Sieg, die Startkarte zählt mit
    BEDENKEN: [60, 90, 120, 0],    // Sekunden zum Beraten, 0: ohne Limit
    MUENZEN: 2, MUENZEN_MAX: 5,    // Münzen am Anfang und höchstens
    KLAUEN: 25,                    // Sekunden, in denen die andern eine Münze setzen dürfen
    ZEIT_AUFLOESUNG: 25,

    STANDARD: { jahrzehnte: [], genres: [], stufe: 'gemischt', modus: 'wahl', anzahl: 10, zeit: 20, tippen: 'beide', wertung: 'jeder', teams: 2, ziel: 10, bedenken: 90 }, // leere Auswahl heißt: alle

    /** Macht aus beliebigen Angaben gültige Einstellungen. */
    pruefen(x) {
      const o = x && typeof x === 'object' ? x : {}, S = Q.STANDARD, aus = (k, liste) => (liste.includes(o[k]) ? o[k] : S[k]);
      const teil = (v, liste) => (Array.isArray(v) ? liste.filter((e) => v.includes(e)) : []);
      return {
        jahrzehnte: teil(o.jahrzehnte, Q.JAHRZEHNTE), genres: teil(o.genres, Object.keys(Q.GENRES)), stufe: aus('stufe', Object.keys(Q.STUFEN)),
        modus: aus('modus', Object.keys(Q.MODI)), anzahl: aus('anzahl', Q.ANZAHL), zeit: aus('zeit', Q.ZEIT),
        tippen: aus('tippen', Object.keys(Q.TIPPEN)), wertung: aus('wertung', Object.keys(Q.WERTUNG)),
        teams: aus('teams', Q.TEAMS), ziel: aus('ziel', Q.ZIEL), bedenken: aus('bedenken', Q.BEDENKEN),
      };
    },
    passt(lied, r) {
      return lied.stufe <= Object.keys(Q.STUFEN).indexOf(r.stufe) + 1 && (!r.jahrzehnte.length || r.jahrzehnte.includes(Math.floor(lied.jahr / 10) * 10)) && (!r.genres.length || lied.genres.some((g) => r.genres.includes(g)));
    },
    /** So viele Lieder braucht die Zeitleiste mindestens, damit sie nicht mittendrin ausgeht */
    mindestens(r) { return r.modus === 'zeitleiste' ? 40 : Q.MINDESTENS; },
    felder(r) { return r.tippen === 'beide' ? ['titel', 'interpret'] : [r.tippen]; },
    /** Richtige Antwort: 500 Punkte, dazu bis zu 500 fürs Tempo. rest: Anteil der Zeit, der noch übrig ist */
    punkteWahl(richtig, rest) { return richtig ? 500 + Math.round(Math.max(0, Math.min(1, rest)) * 50) * 10 : 0; },
    /** Je näher am Jahr, desto mehr. Tempo zählt hier nicht. */
    punkteJahr(daneben) { const d = Math.abs(daneben); return d === 0 ? 1000 : d === 1 ? 800 : d === 2 ? 650 : d === 3 ? 500 : d <= 5 ? 300 : d <= 10 ? 100 : 0; },
  };
  if (typeof module !== 'undefined') module.exports = Q; else root.QREGELN = Q;
})(typeof self !== 'undefined' ? self : this);
