'use strict';
/*
 * Schafkopf: alle Regeln, ohne Netzwerk und ohne Anzeige. Server, Bots und Browser benutzen dieselbe Datei.
 * Karten: Farbe + Wert, zum Beispiel EO = Eichel-Ober. Farben E Eichel, G Laub, H Herz, S Schell.
 * Werte A Sau, X Zehn, K König, O Ober, U Unter, 9, 8, 7. Grundlage: Regeln der Schafkopfschule e.V. (2007).
 */
(function (root) {
  const FARBEN = ['E', 'G', 'H', 'S'];                         // zugleich die Rangfolge der Ober und Unter
  const FARBNAME = { E: 'Eichel', G: 'Laub', H: 'Herz', S: 'Schell' };
  const WERTNAME = { A: 'Sau', X: 'Zehn', K: 'König', O: 'Ober', U: 'Unter', 9: 'Neun', 8: 'Acht', 7: 'Sieben' };
  const WERTE = ['A', 'X', 'K', 'O', 'U', '9', '8', '7'];
  const AUGEN = { A: 11, X: 10, K: 4, O: 3, U: 2, 9: 0, 8: 0, 7: 0 };
  const DECK = FARBEN.flatMap((f) => WERTE.map((w) => f + w));
  const name = (c) => `${FARBNAME[c[0]]}-${WERTNAME[c[1]]}`;
  const augen = (karten) => karten.reduce((s, c) => s + AUGEN[c[1]], 0);

  /*
   * Spielarten. Neue Arten (Bettel, Hochzeit) kommen hier dazu:
   *   rang      Reihenfolge beim Ansagen. Zwischenwerte, damit gespeicherte Partien ihre alten Ränge behalten
   *   extra     gibt es nur, wenn der gleichnamige Schalter an ist
   *   herren    welche Werte immer Trumpf sind, vom höchsten an
   *   trumpf    feste Trumpffarbe, 'wahl' = der Spieler wählt sie, null = keine
   *   allein    einer gegen drei      ruf   mit gerufener Sau
   *   laufAb/laufMax   ab wie vielen und bis zu wie vielen Karten Laufende zählen
   */
  const ARTEN = {
    ramsch: { rang: 0, name: 'Ramsch', herren: 'OU', trumpf: 'H', jeder: true },
    sauspiel: { rang: 1, name: 'Sauspiel', herren: 'OU', trumpf: 'H', ruf: true, grund: 1, laufAb: 3, laufMax: 14 },
    farbgeier: { rang: 1.2, name: 'Farbgeier', herren: 'O', trumpf: 'wahl', allein: true, extra: true, grund: 5, laufAb: 2, laufMax: 8 },
    farbwenz: { rang: 1.4, name: 'Farbwenz', herren: 'U', trumpf: 'wahl', allein: true, extra: true, grund: 5, laufAb: 2, laufMax: 8 },
    geier: { rang: 1.6, name: 'Geier', herren: 'O', trumpf: null, allein: true, extra: true, grund: 5, laufAb: 2, laufMax: 4 },
    wenz: { rang: 2, name: 'Wenz', herren: 'U', trumpf: null, allein: true, grund: 5, laufAb: 2, laufMax: 4 },
    solo: { rang: 3, name: 'Solo', herren: 'OU', trumpf: 'wahl', allein: true, grund: 5, laufAb: 3, laufMax: 8 },
    wenztout: { rang: 4, name: 'Wenz-Tout', herren: 'U', trumpf: null, allein: true, tout: true, grund: 5, laufAb: 2, laufMax: 4 },
    solotout: { rang: 5, name: 'Solo-Tout', herren: 'OU', trumpf: 'wahl', allein: true, tout: true, grund: 5, laufAb: 3, laufMax: 8 },
    sie: { rang: 6, name: 'Sie', herren: 'OU', trumpf: null, allein: true, grund: 5, laufAb: 3, laufMax: 8 },
  };
  const ANSAGBAR = Object.keys(ARTEN).filter((a) => ARTEN[a].rang > 0 && a !== 'sie');
  const artMitRang = (r) => Object.keys(ARTEN).find((a) => ARTEN[a].rang === r);

  /* ---------- Einstellungen, der erste Wert ist voreingestellt ---------- */
  const SCHALTER = [
    { id: 'weiter', name: 'Wenn alle „Weiter“ sagen', werte: [['neu', 'Neu geben'], ['ramsch', 'Ramsch']] },
    { id: 'kontra', name: 'Kontra', werte: [[true, 'An'], [false, 'Aus']] },
    { id: 'laufende', name: 'Laufende', werte: [[true, 'An'], [false, 'Aus']] },
    { id: 'tout', name: 'Tout', werte: [[true, 'An'], [false, 'Aus']] },
    { id: 'geier', name: 'Geier', werte: [[true, 'An'], [false, 'Aus']] },
    { id: 'farbwenz', name: 'Farbwenz', werte: [[true, 'An'], [false, 'Aus']] },
    { id: 'farbgeier', name: 'Farbgeier', werte: [[true, 'An'], [false, 'Aus']] },
    { id: 'spiele', name: 'Anzahl Spiele', werte: [[16, '16'], [8, '8'], [32, '32'], [0, 'Endlos']] },
  ];
  const pruefen = (x) => Object.fromEntries(SCHALTER.map((s) => [s.id, s.werte.some(([w]) => w === (x || {})[s.id]) ? x[s.id] : s.werte[0][0]]));
  const STANDARD = pruefen(null);

  /* ---------- Trumpf und Reihenfolge. Ein Spiel ist { art, farbe?, sau? } ---------- */
  const trumpffarbe = (sp) => (ARTEN[sp.art].trumpf === 'wahl' ? sp.farbe : ARTEN[sp.art].trumpf);
  const istTrumpf = (c, sp) => ARTEN[sp.art].herren.includes(c[1]) || c[0] === trumpffarbe(sp);
  /** Alle Trümpfe vom höchsten zum niedrigsten. */
  function truempfe(sp) {
    const { herren } = ARTEN[sp.art], f = trumpffarbe(sp);
    return [...[...herren].flatMap((w) => FARBEN.map((x) => x + w)), ...(f ? WERTE.filter((w) => !herren.includes(w)).map((w) => f + w) : [])];
  }
  /** Reihenfolge in einer normalen Farbe. */
  const farbreihe = (sp) => WERTE.filter((w) => !ARTEN[sp.art].herren.includes(w));
  /** Wozu gehört die Karte beim Bedienen? 'T' für Trumpf, sonst ihre Farbe. */
  const gruppe = (c, sp) => (istTrumpf(c, sp) ? 'T' : c[0]);
  /** Größer ist stärker. Nur innerhalb einer Gruppe vergleichbar, Trumpf liegt über allem. */
  function staerke(c, sp) { return istTrumpf(c, sp) ? 100 - truempfe(sp).indexOf(c) : 10 - farbreihe(sp).indexOf(c[1]); }
  /** Index der Karte, die den Stich gewinnt. */
  function gewinner(karten, sp) {
    let best = 0;
    for (let i = 1; i < karten.length; i++) {
      const c = karten[i], b = karten[best];
      if ((istTrumpf(c, sp) || gruppe(c, sp) === gruppe(b, sp)) && staerke(c, sp) > staerke(b, sp)) best = i;
    }
    return best;
  }

  /* ---------- Welche Karte darf gelegt werden? ---------- */
  /**
   * null, wenn die Karte erlaubt ist, sonst der Grund als Satz.
   * liegt: Karten, die im Stich schon liegen. gesucht: Wurde die Farbe der gerufenen Sau in einem früheren Stich angespielt?
   */
  function verbot(c, hand, liegt, sp, gesucht) {
    const sau = sp.sau && !gesucht && hand.includes(sp.sau) ? sp.sau : null, inRuf = (x) => gruppe(x, sp) === sau[0];
    if (!liegt.length) {
      if (sau && c !== sau && inRuf(c) && hand.filter(inRuf).length < 4) return `Du hast die gerufene ${name(sau)}. Spielst du ${FARBNAME[sau[0]]} an, muss es die Sau sein. Kleiner geht nur, wenn du vier Karten davon hast.`;
      return null;
    }
    const g = gruppe(liegt[0], sp), passt = hand.filter((x) => gruppe(x, sp) === g);
    if (passt.length) {
      if (gruppe(c, sp) !== g) return g === 'T' ? 'Trumpf ist angespielt. Du hast Trumpf, also musst du einen legen.' : `${FARBNAME[g]} ist angespielt. Du hast ${FARBNAME[g]}, also musst du es legen.`;
      if (sau && g === sau[0] && c !== sau) return `${FARBNAME[g]} ist zum ersten Mal angespielt. Du musst die gerufene Sau legen.`;
      return null;
    }
    if (c === sau && hand.length > 1) return `Die gerufene Sau darfst du nicht abwerfen, solange ${FARBNAME[sau[0]]} nicht angespielt wurde.`;
    return null;
  }
  const erlaubt = (hand, liegt, sp, gesucht) => hand.filter((c) => !verbot(c, hand, liegt, sp, gesucht));

  /* ---------- Was kann man mit einem Blatt ansagen? ---------- */
  const eigene = (hand, f, herren = 'OU') => hand.some((c) => c[0] === f && !herren.includes(c[1]));
  /** Farben, deren Sau gerufen werden darf. */
  const rufbar = (hand) => ['E', 'G', 'S'].filter((f) => !hand.includes(f + 'A') && eigene(hand, f));
  /** Farben, die bei dieser Spielart Trumpf werden dürfen. */
  const soloFarben = (hand, art = 'solo') => FARBEN.filter((f) => eigene(hand, f, ARTEN[art].herren));
  const istSie = (hand) => hand.length === 8 && hand.every((c) => c[1] === 'O' || c[1] === 'U');
  /** Erlaubte Spielarten mit diesem Blatt, von niedrig nach hoch. */
  const moeglich = (hand, rules) => ANSAGBAR.filter((a) => (!ARTEN[a].tout || rules.tout) && (!ARTEN[a].extra || rules[a]) && (!ARTEN[a].ruf || rufbar(hand).length) && (ARTEN[a].trumpf !== 'wahl' || soloFarben(hand, a).length));
  /** Ist das ein gültiges Spiel für dieses Blatt? Liefert es bereinigt zurück oder null. */
  function spielPruefen(x, hand, rules) {
    if (!x || !moeglich(hand, rules).includes(x.art)) return null;
    const a = ARTEN[x.art];
    if (a.ruf) return rufbar(hand).includes(x.farbe) ? { art: x.art, sau: x.farbe + 'A' } : null;
    if (a.trumpf === 'wahl') return soloFarben(hand, x.art).includes(x.farbe) ? { art: x.art, farbe: x.farbe } : null;
    return { art: x.art };
  }
  const spielName = (sp) => (sp.sau ? `Sauspiel auf die ${name(sp.sau)}` : sp.farbe ? `${FARBNAME[sp.farbe]}-${ARTEN[sp.art].name}` : ARTEN[sp.art].name);

  /* ---------- Abrechnung ---------- */
  /** Wie viele der höchsten Trümpfe hat diese Seite lückenlos? 0, wenn es für Laufende nicht reicht. */
  function laufende(karten, sp) {
    const a = ARTEN[sp.art], h = new Set(karten); let n = 0;
    for (const c of truempfe(sp)) { if (!h.has(c)) break; n++; }
    n = Math.min(n, a.laufMax);
    return n >= a.laufAb ? n : 0;
  }
  const mal = (k) => ({ 1: '', 2: 'Kontra', 4: 'Kontra und Retour' }[k]);
  /**
   * e: { sp, spieler, partner, augen[4], stiche[4], haende[4] (nach dem Austeilen), kontra 1|2|4 }
   * Liefert Sieger, Betrag, Punkte je Platz und die Schritte zum Erklären.
   */
  function abrechnen(e, rules) {
    const a = ARTEN[e.sp.art], seiteS = [e.spieler, ...(a.ruf ? [e.partner] : [])], seiteG = [0, 1, 2, 3].filter((i) => !seiteS.includes(i));
    const sum = (seite, l) => seite.reduce((s, i) => s + l[i], 0), schritte = [];
    if (e.sp.art === 'sie') {
      const lauf = rules.laufende ? 8 : 0, betrag = (a.grund + lauf) * 4;
      schritte.push(['Grundwert Solo', `${a.grund}`]); if (lauf) schritte.push(['8 Laufende', '+8']); schritte.push(['Sie zählt vierfach', '×4']);
      return { gewonnen: true, augenS: 120, augenG: 0, schneider: false, schwarz: false, lauf, laufSeite: 'S', kontra: 1, betrag, schritte, seiteS, seiteG, punkte: [0, 1, 2, 3].map((i) => (i === e.spieler ? 3 * betrag : -betrag)) };
    }
    const augenS = sum(seiteS, e.augen), augenG = sum(seiteG, e.augen), stS = sum(seiteS, e.stiche), stG = sum(seiteG, e.stiche);
    const gewonnen = a.tout ? stS === 8 : augenS >= 61;
    const schwarz = !a.tout && (gewonnen ? stS : stG) === 8, schneider = !a.tout && !schwarz && (gewonnen ? augenS >= 91 : augenG >= 90);
    const lS = laufende(seiteS.flatMap((i) => e.haende[i]), e.sp), lG = laufende(seiteG.flatMap((i) => e.haende[i]), e.sp), lauf = rules.laufende ? lS || lG : 0;
    let betrag = a.grund; schritte.push([`Grundwert ${a.name.replace('-Tout', '')}`, String(a.grund)]);
    if (schwarz) { betrag += 2; schritte.push(['Schwarz, alle Stiche gemacht', '+2']); }
    if (schneider) { betrag += 1; schritte.push(['Schneider', '+1']); }
    if (lauf) { betrag += lauf; schritte.push([`${lauf} Laufende`, `+${lauf}`]); }
    if (a.tout) { betrag *= 2; schritte.push(['Tout zählt doppelt', '×2']); }
    if (e.kontra > 1) { betrag *= e.kontra; schritte.push([mal(e.kontra), `×${e.kontra}`]); }
    const punkte = [0, 1, 2, 3].map((i) => (seiteS.includes(i) === gewonnen ? 1 : -1) * betrag * (a.allein && i === e.spieler ? 3 : 1));
    return { gewonnen, augenS, augenG, schneider, schwarz, lauf, laufSeite: lS ? 'S' : lG ? 'G' : null, kontra: e.kontra, betrag, schritte, seiteS, seiteG, punkte };
  }
  /** Ramsch: jeder für sich. stichkarten[i]: alle Karten aus den Stichen von Platz i. */
  function ramschAbrechnen(e) {
    const sp = { art: 'ramsch' }, alle = [0, 1, 2, 3], jungfrau = alle.filter((i) => !e.stiche[i]), durch = alle.find((i) => e.stiche[i] === 8);
    if (durch != null) return { durchmarsch: durch, verlierer: null, jungfrau: [], betrag: 7, schritte: [['Durchmarsch, alle Stiche gemacht', '7']], punkte: alle.map((i) => (i === durch ? 21 : -7)) };
    const tr = e.stichkarten.map((k) => k.filter((c) => istTrumpf(c, sp))), hoch = tr.map((k) => Math.max(0, ...k.map((c) => staerke(c, sp))));
    let v = alle, grund = 'augen';
    for (const [art, l] of [['augen', e.augen], ['stiche', e.stiche], ['truempfe', tr.map((k) => k.length)], ['hoechster', hoch]]) {
      const m = Math.max(...v.map((i) => l[i])); v = v.filter((i) => l[i] === m); grund = art; if (v.length === 1) break;
    }
    if (v.length > 1) return { durchmarsch: null, verlierer: null, gleich: v, jungfrau, betrag: 0, schritte: [['Vollkommener Gleichstand, niemand zahlt', '0']], punkte: [0, 0, 0, 0] };
    const betrag = 2 ** jungfrau.length, schritte = [['Ramsch', '1'], ...jungfrau.map(() => ['Jungfrau, ein Spieler ohne Stich', '×2'])];
    return { durchmarsch: null, verlierer: v[0], grund, jungfrau, betrag, schritte, punkte: alle.map((i) => (i === v[0] ? -3 * betrag : betrag)) };
  }

  /* ---------- Sortieren und Erklären ---------- */
  /** Trümpfe zuerst, dann die Farben, jeweils von hoch nach niedrig. Ohne Spiel sortiert wie beim Sauspiel. */
  function sortieren(hand, sp = { art: 'sauspiel' }) {
    const rang = (c) => (istTrumpf(c, sp) ? 0 : 1 + FARBEN.indexOf(c[0]));
    return hand.slice().sort((x, y) => rang(x) - rang(y) || staerke(y, sp) - staerke(x, sp));
  }
  /** Ein Satz, warum der Stich an diese Karte geht. */
  function warum(karten, sp) {
    const w = karten[gewinner(karten, sp)], tr = karten.filter((c) => istTrumpf(c, sp)), a = karten[0];
    if (istTrumpf(w, sp)) return tr.length === 1 ? (a === w ? `${name(w)} ist der einzige Trumpf im Stich.` : `${name(w)} ist Trumpf und sticht ${FARBNAME[a[0]]}.`) : `${name(w)} ist der höchste Trumpf im Stich.`;
    return `Kein Trumpf im Stich, ${name(w)} ist die höchste Karte in ${FARBNAME[w[0]]}.`;
  }

  const api = { FARBEN, FARBNAME, WERTE, WERTNAME, AUGEN, DECK, ARTEN, ANSAGBAR, SCHALTER, STANDARD, pruefen, name, augen, artMitRang, trumpffarbe, istTrumpf, truempfe, farbreihe, gruppe, staerke, gewinner, verbot, erlaubt, rufbar, soloFarben, istSie, moeglich, spielPruefen, spielName, laufende, abrechnen, ramschAbrechnen, sortieren, warum };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SKREGELN = api;
})(this);
