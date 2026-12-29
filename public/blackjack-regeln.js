'use strict';
/*
 * Blackjack: Karten, Werte, erlaubte Züge, Abrechnung und Tipp-Hilfe. Ohne Netzwerk und ohne Anzeige.
 * Server, Bots und Browser benutzen dieselbe Datei. Der Ablauf am Tisch steht in blackjack/engine.js.
 * Karten: Farbe + Wert. Farben K Kreuz, P Pik, H Herz, R Karo. Werte 2 bis 9, X Zehn, B Bube, D Dame, K König, A Ass.
 */
(function (root) {
  const FARBEN = ['K', 'P', 'H', 'R'], FARBNAME = { K: 'Kreuz', P: 'Pik', H: 'Herz', R: 'Karo' };
  const WERTE = ['2', '3', '4', '5', '6', '7', '8', '9', 'X', 'B', 'D', 'K', 'A'];
  const WERTNAME = { X: '10', B: 'Bube', D: 'Dame', K: 'König', A: 'Ass' };
  const DECK = FARBEN.flatMap((f) => WERTE.map((w) => f + w));
  const DECKS = 6, MISCHEN_AB = (DECKS * 52) / 4; // so viele Karten sind noch da, wenn drei Viertel verbraucht sind
  const PLAETZE = 7, HAENDE_MAX = 4;
  const START = 1000, MIN = 10, SCHRITT = 10, CHIPS = [10, 50, 100, 500, 1000];
  /* Nach oben zählt nur, was man hat. Bei einer Billion ist Schluss, damit immer genau gerechnet wird. */
  const MAX = 1e12;
  const name = (c) => `${FARBNAME[c[0]]} ${WERTNAME[c[1]] || c[1]}`;
  /** Dateiname eines eigenen Kartenbilds, zum Beispiel kreuz-koenig */
  const datei = (c) => `${FARBNAME[c[0]].toLowerCase()}-${{ X: '10', B: 'bube', D: 'dame', K: 'koenig', A: 'ass' }[c[1]] || c[1]}`;

  const kartenwert = (c) => (c[1] === 'A' ? 11 : 'XBDK'.includes(c[1]) ? 10 : Number(c[1]));
  /** Punkte einer Hand. weich: Ein Ass zählt gerade 11. */
  function wert(karten) {
    let summe = 0, asse = 0;
    for (const c of karten) { const w = kartenwert(c); summe += w; if (w === 11) asse++; }
    while (summe > 21 && asse) { summe -= 10; asse--; }
    return { summe, weich: asse > 0 };
  }
  const punkte = (karten) => { const w = wert(karten); return w.weich && w.summe < 21 ? `${w.summe - 10} / ${w.summe}` : String(w.summe); };
  const istBlackjack = (karten) => karten.length === 2 && wert(karten).summe === 21;

  /* ---------- Einstellungen, der erste Wert ist voreingestellt ---------- */
  const SCHALTER = [
    { id: 'gleichzeitig', name: 'Reihenfolge', werte: [[false, 'Reihum'], [true, 'Alle gleichzeitig']] },
    { id: 'blackjack', name: 'Blackjack zahlt', werte: [['3:2', '3:2'], ['1:1', '1:1']] },
    { id: 'weich17', name: 'Bank bei weicher 17', werte: [['haelt', 'Hält'], ['zieht', 'Zieht']] },
    { id: 'versicherung', name: 'Versicherung', werte: [[true, 'An'], [false, 'Aus']] },
    { id: 'aufgeben', name: 'Aufgeben', werte: [[false, 'Aus'], [true, 'An']] },
  ];
  const pruefen = (x) => Object.fromEntries(SCHALTER.map((s) => [s.id, s.werte.some(([w]) => w === (x || {})[s.id]) ? x[s.id] : s.werte[0][0]]));
  const STANDARD = pruefen(null);
  /** Ändert etwas an der Rechnung hinter der Tipp-Hilfe? Die Reihenfolge der Spieler tut das nicht. */
  const tippGilt = (r) => SCHALTER.every((s) => s.id === 'gleichzeitig' || r[s.id] === s.werte[0][0]);

  /* ---------- Setzen ---------- */
  /** Höchster erlaubter Einsatz bei so vielen Chips */
  const maxEinsatz = (chips) => Math.min(MAX, Math.floor(chips / SCHRITT) * SCHRITT);
  const einsatzGueltig = (n, chips) => Number.isInteger(n) && n >= MIN && n <= maxEinsatz(chips) && n % SCHRITT === 0;

  /* ---------- Züge ---------- */
  /**
   * hand: { karten, einsatz, fertig, geteilt, ass (geteiltes Ass) }, haende: alle Hände des Spielers, chips: was er noch frei hat
   */
  function zuege(hand, haende, chips, rules) {
    if (!hand || hand.fertig) return [];
    const z = ['ziehen', 'halten'], zwei = hand.karten.length === 2;
    if (zwei && !hand.ass && chips >= hand.einsatz) {
      z.push('verdoppeln');
      if (haende.length < HAENDE_MAX && kartenwert(hand.karten[0]) === kartenwert(hand.karten[1])) z.push('teilen');
    }
    if (rules.aufgeben && zwei && haende.length === 1 && !hand.geteilt) z.push('aufgeben');
    return z;
  }

  /* ---------- Bank ---------- */
  function bankZieht(karten, rules) { const w = wert(karten); return w.summe < 17 || (w.summe === 17 && w.weich && rules.weich17 === 'zieht'); }
  const offen = (h) => !h.ueberkauft && !h.aufgegeben;
  /** spieler: [{ haende, versicherung }]. Braucht die Bank ihre zweite Karte noch? Und muss sie danach weiterziehen? */
  function bankBraucht(spieler, bank) {
    const alle = spieler.flatMap((s) => s.haende), vergleichen = alle.some((h) => offen(h) && !h.blackjack);
    const kannBlackjack = kartenwert(bank[0]) >= 10; // sonst steht fest, dass die Bank keinen Blackjack bekommt
    const zweite = vergleichen || spieler.some((s) => s.versicherung > 0) || (kannBlackjack && alle.some((h) => h.blackjack || h.aufgegeben));
    return { zweite, weiter: vergleichen };
  }

  /* ---------- Abrechnung ---------- */
  /**
   * s: { haende: [{ karten, einsatz, blackjack, ueberkauft, aufgegeben }], versicherung, grund (ursprünglicher Einsatz) }
   * Liefert je Hand { art, zurueck, netto } und die Versicherung. zurueck: so viele Chips gehen an den Spieler.
   */
  function abrechnen(s, bank, rules) {
    const bankBJ = istBlackjack(bank), b = wert(bank).summe;
    // Bank-Blackjack: Verloren ist nur der ursprüngliche Einsatz. Hände über 21 sind schon verloren und zählen darauf an.
    let rest = bankBJ ? Math.max(0, s.grund - s.haende.filter((h) => h.ueberkauft).reduce((x, h) => x + h.einsatz, 0)) : 0;
    const haende = s.haende.map((h) => {
      const e = h.einsatz, x = (art, zurueck) => ({ art, zurueck, netto: zurueck - e });
      if (h.ueberkauft) return x('ueberkauft', 0);
      if (bankBJ) {
        if (h.blackjack) return x('gleich', e);
        const weg = Math.min(rest, e); rest -= weg;
        return x('bankblackjack', e - weg);
      }
      if (h.aufgegeben) return x('aufgegeben', e / 2);
      if (h.blackjack) return x('blackjack', e + (rules.blackjack === '1:1' ? e : (e * 3) / 2));
      const p = wert(h.karten).summe;
      return b > 21 || p > b ? x('gewonnen', 2 * e) : p === b ? x('gleich', e) : x('verloren', 0);
    });
    const v = s.versicherung || 0, versicherung = v ? { einsatz: v, zurueck: bankBJ ? 3 * v : 0, netto: bankBJ ? 2 * v : -v } : null;
    const zurueck = haende.reduce((x, h) => x + h.zurueck, 0) + (versicherung ? versicherung.zurueck : 0);
    return { haende, versicherung, zurueck, netto: haende.reduce((x, h) => x + h.netto, 0) + (versicherung ? versicherung.netto : 0) };
  }

  /* ---------- Tipp-Hilfe ---------- */
  const zwischen = (x, a, b) => x >= a && x <= b;
  /** Rechnerisch bester Zug nach den Standardregeln. kann: erlaubte Züge. Liefert { zug, grund }. */
  function tipp(karten, bankkarte, kann) {
    const g = kartenwert(bankkarte), { summe: s, weich } = wert(karten), d = kann.includes('verdoppeln');
    const bank = g === 11 ? 'ein Ass' : `eine ${g}`, schwach = zwischen(g, 2, 6), x = (zug, grund) => ({ zug, grund });
    if (kann.includes('teilen')) {
      const p = kartenwert(karten[0]);
      if (p === 11) return x('teilen', 'Zwei Asse sind zusammen nur 12, einzeln aber zwei starke Anfänge mit 11.');
      if (p === 8) return x('teilen', '16 ist die schlechteste Hand. Zweimal mit 8 neu anfangen ist besser.');
      if (([2, 3, 7].includes(p) && zwischen(g, 2, 7)) || (p === 4 && zwischen(g, 5, 6)) || (p === 6 && zwischen(g, 2, 6)) || (p === 9 && (zwischen(g, 2, 6) || g === 8 || g === 9)))
        return x('teilen', p === 9 ? `Gegen ${bank} bringen zwei Hände mit 9 mehr als eine 18.` : `Gegen ${bank} hast du mit zwei Händen bessere Aussichten als mit einer ${s}.`);
    }
    if (weich) {
      if (s >= 19) return x('halten', `${s} ist stark, das wird kaum besser.`);
      const doppelt = (s === 13 || s === 14) ? zwischen(g, 5, 6) : (s === 15 || s === 16) ? zwischen(g, 4, 6) : (s === 17 || s === 18) ? zwischen(g, 3, 6) : false;
      if (doppelt && d) return x('verdoppeln', `Die Bank ist mit ${g === 11 ? 'einem Ass' : `einer ${g}`} schwach, und mit deinem Ass kannst du dich nicht überkaufen.`);
      if (s === 18 && (doppelt || [2, 7, 8].includes(g))) return x('halten', `18 reicht gegen ${bank} meistens.`);
      return x('ziehen', s === 18 ? `Gegen ${bank} ist 18 zu wenig, und überkaufen kannst du dich nicht.` : 'Mit dem Ass kannst du dich nicht überkaufen, eine Karte kann nur helfen.');
    }
    if (s >= 17) return x('halten', `Mit ${s} würdest du dich beim Ziehen zu oft überkaufen.`);
    if (s >= 13) return schwach ? x('halten', `Die Bank zeigt ${bank} und überkauft sich oft. Lass sie das Risiko nehmen.`) : x('ziehen', `Gegen ${bank} gewinnt ${s} fast nur, wenn sich die Bank überkauft. Ziehen ist etwas besser.`);
    if (s === 12) return zwischen(g, 4, 6) ? x('halten', `Die Bank zeigt ${bank} und überkauft sich oft. Lass sie das Risiko nehmen.`) : x('ziehen', 'Bei 12 überkaufst du dich nur mit einer Zehn oder einem Bild.');
    const doppelt = (s === 9 && zwischen(g, 3, 6)) || (s === 10 && zwischen(g, 2, 9)) || (s === 11 && zwischen(g, 2, 10));
    if (doppelt && d) return x('verdoppeln', `Mit ${s} triffst du oft eine starke Hand, und die Bank zeigt nur ${bank}.`.replace('nur eine 10', 'kein Ass'));
    return x('ziehen', `Mit ${s} kannst du dich nicht überkaufen.`);
  }

  const api = { FARBEN, FARBNAME, WERTE, WERTNAME, DECK, DECKS, MISCHEN_AB, PLAETZE, HAENDE_MAX, START, MIN, MAX, SCHRITT, CHIPS, SCHALTER, STANDARD, name, datei, kartenwert, wert, punkte, istBlackjack, pruefen, tippGilt, maxEinsatz, einsatzGueltig, zuege, bankZieht, bankBraucht, abrechnen, tipp };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.BJREGELN = api;
})(this);
