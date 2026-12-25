'use strict';
/*
 * ZENTRALE STELLE für die regionalen Regeln. Server und Browser lesen dieselbe Datei.
 *
 * Eine Regel-Einstellung r besteht aus:
 *   punkte: 11 | 15 | 18         Punkte zum Sieg. Gestrichen ist man zwei Punkte davor.
 *   krit:   'bayern'             Max, Bell, Spitz
 *           'weli'               Max, Weli, Spitz
 *           'ohne'               keine Kritischen
 *   weli:   'ohne'               32 Karten
 *           'trumpf'             33 Karten, der Weli ist immer der kleinste Trumpf
 *           'schell'             33 Karten, der Weli ist die kleinste Schell
 *   guate:  true | false         Der Trumpf über dem Rechten sticht alles (bei Sau der Siebener, beim Weli keiner)
 *   zwang:  'haubi'              Trumpf oder Kritisch nur, wenn der Haubi den ersten Stich eröffnet, und nur bis er weggestochen ist
 *           'trumpf'             Wird Trumpf ausgespielt, muss Trumpf oder ein Schlag zugegeben werden
 *
 * Quellen der Vorlagen: pagat.com/trumps/watten.html, de.wikipedia.org/wiki/Watten, watten-suedtirol.com, innsbruck.info
 */
(function (root) {
  const VORLAGEN = [
    { id: 'haus', name: 'Hausregeln', text: 'Bayerisch mit Max, Bell und Spitz, bis 15.', r: { punkte: 15, krit: 'bayern', weli: 'ohne', guate: false, zwang: 'haubi' } },
    { id: 'bayern11', name: 'Bayerisch bis 11', text: 'Wie die Hausregeln, nur kürzer.', r: { punkte: 11, krit: 'bayern', weli: 'ohne', guate: false, zwang: 'haubi' } },
    { id: 'tirol', name: 'Tirol', text: 'Mit Weli, ohne Kritische. Trumpf muss zugegeben werden. Bis 11.', r: { punkte: 11, krit: 'ohne', weli: 'trumpf', guate: false, zwang: 'trumpf' } },
    { id: 'tirolkrit', name: 'Tirol kritisch', text: 'Kritische sind Max, Weli und Spitz. Trumpf muss zugegeben werden. Bis 11.', r: { punkte: 11, krit: 'weli', weli: 'trumpf', guate: false, zwang: 'trumpf' } },
    { id: 'suedtirol', name: 'Südtirol mit Guatem', text: 'Mit Weli und dem Guaten als höchster Karte, ohne Kritische. Bis 15.', r: { punkte: 15, krit: 'ohne', weli: 'schell', guate: true, zwang: 'trumpf' } },
  ];
  const SCHALTER = [
    { id: 'punkte', name: 'Gespielt wird bis', werte: [[11, '11'], [15, '15'], [18, '18']] },
    { id: 'krit', name: 'Kritische', werte: [['bayern', 'Max, Bell, Spitz'], ['weli', 'Max, Weli, Spitz'], ['ohne', 'Keine']] },
    { id: 'weli', name: 'Weli', werte: [['ohne', 'Ohne'], ['trumpf', 'Immer Trumpf'], ['schell', 'Zählt zu Schell']] },
    { id: 'guate', name: 'Guater', werte: [[false, 'Ohne'], [true, 'Mit']] },
    { id: 'zwang', name: 'Trumpf zugeben', werte: [['haubi', 'Nur beim Haubi im ersten Stich'], ['trumpf', 'Immer, wenn Trumpf kommt']] },
  ];
  const HAUS = VORLAGEN[0].r;
  const WERTE = ['6', '7', '8', '9', 'X', 'U', 'O', 'K', 'A']; // aufsteigend, 6 ist der Weli
  const WELI = 'S6';
  const KRIT = { bayern: ['HK', 'S7', 'E7'], weli: ['HK', 'S6', 'E7'], ohne: [] }; // absteigend
  const KRIT_NAME = { HK: 'Max', S7: 'Bell', S6: 'Weli', E7: 'Spitz' };

  /** Macht aus einer beliebigen Eingabe eine gültige Einstellung. Unbekanntes fällt auf die Hausregeln zurück. */
  function pruefen(x) {
    const r = {};
    for (const s of SCHALTER) r[s.id] = x && s.werte.some(([w]) => w === x[s.id]) ? x[s.id] : HAUS[s.id];
    if (r.krit === 'weli') r.weli = 'trumpf'; // Als Kritischer ist er ohnehin immer dabei
    return r;
  }
  const vorlage = (r) => VORLAGEN.find((v) => SCHALTER.every((s) => v.r[s.id] === r[s.id])) || null;

  const kritische = (r = HAUS) => KRIT[r.krit];
  /** Karte zu einem Zeichen: Die drei Gesten stehen für die drei Kritischen in ihrer Reihenfolge. */
  const zeichenKarte = (sign, r = HAUS) => kritische(r)[['max', 'bell', 'spitz'].indexOf(sign)] || null;

  /** Haubi oder Rechter: der Schlag in der Trumpffarbe. Ist der Weli Schlag, ist er es selbst. */
  const haubi = (trumpf, schlag) => (!trumpf || !schlag ? null : schlag === '6' ? WELI : trumpf + schlag);
  const haubiName = (r = HAUS) => (r.krit === 'bayern' ? 'Haubi' : 'Rechter');

  function guater(trumpf, schlag, r = HAUS) {
    if (!r.guate || !trumpf || !schlag || schlag === '6') return null;
    return trumpf + (schlag === 'A' ? '7' : WERTE[WERTE.indexOf(schlag) + 1]);
  }

  /** Gehört die Karte zum Trumpf? Kritische zählen extra. */
  function istTrumpf(card, trumpf, schlag, r = HAUS) {
    return card[0] === trumpf || (card === WELI && (r.weli === 'trumpf' || schlag === '6'));
  }

  /** Stärke einer Karte im Stich. Bei Gleichstand gewinnt die zuerst gespielte. */
  function staerke(card, ledSuit, trumpf, schlag, r = HAUS) {
    const k = kritische(r).indexOf(card);
    if (k >= 0) return 1000 - k;
    if (card === guater(trumpf, schlag, r)) return 950;
    if (card === haubi(trumpf, schlag)) return 900;
    if (card[1] === schlag) return 800;                                  // übrige Schläge
    if (trumpf && istTrumpf(card, trumpf, schlag, r)) return 700 + WERTE.indexOf(card[1]); // Weli als Trumpf: 700
    if (card[0] === ledSuit) return 100 + WERTE.indexOf(card[1]);
    return 0;
  }

  /** Wurde die ausgespielte Karte in diesem Stich schon überstochen? */
  function ueberstochen(trick, trumpf, schlag, r = HAUS) {
    const led = trick[0].card, s = (c) => staerke(c, led[0], trumpf, schlag, r);
    return trick.some((t) => s(t.card) > s(led));
  }

  /** Welche Karten darf ich spielen? */
  function erlaubt(hand, trick, isFirstTrick, trumpf, schlag, r = HAUS) {
    if (!trick.length) return hand.slice();
    const led = trick[0].card, krit = (c) => kritische(r).includes(c), t = (c) => istTrumpf(c, trumpf, schlag, r);
    if (r.zwang === 'haubi') {
      // Ist der Haubi weggestochen, sind alle, die danach dran sind, frei
      if (isFirstTrick && led === haubi(trumpf, schlag) && !ueberstochen(trick, trumpf, schlag, r)) {
        const must = hand.filter((c) => t(c) || krit(c));
        if (must.length) return must;
      }
      return hand.slice();
    }
    // Trumpf zugeben: Schläge und Kritische dürfen immer, zwingen aber niemanden
    if (t(led) && !krit(led) && hand.some((c) => t(c) && !krit(c))) return hand.filter((c) => t(c) || krit(c) || c[1] === schlag);
    return hand.slice();
  }

  const REGELN = { VORLAGEN, SCHALTER, HAUS, WERTE, WELI, KRIT_NAME, pruefen, vorlage, kritische, zeichenKarte, haubi, haubiName, guater, istTrumpf, staerke, ueberstochen, erlaubt };
  if (typeof module !== 'undefined') module.exports = REGELN; else root.REGELN = REGELN;
})(this);
