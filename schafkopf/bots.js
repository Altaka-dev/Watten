'use strict';
/*
 * Bots für Schafkopf. Sie bekommen nur, was ein Mensch an ihrem Platz auch sieht oder sich merken kann (botView in engine.js).
 * Ansage nach Blattstärke. Beim Spielen schätzen sie für jede erlaubte Karte, wer den Stich bekommt und was sie wert ist.
 * Das sind nur Gewohnheiten der Bots und keine Regeln.
 */
const R = require('../public/schafkopf-regeln');

/* Schwellen, eingestellt über viele Testspiele (siehe Test „Bots“) */
const P = { sauspiel: 11.5, wenz: 11.5, solo: 18.3, farbig: 16, kontra: 15, kontraAllein: 11, retour: 6 };

/* ---------- Ansagen ---------- */

/** Stärke für ein Spiel mit Ober und Unter: jeder Trumpf zählt, hohe mehr, dazu Säue und Farben, die man nicht hat. */
function staerkeTrumpf(hand, sp) {
  const t = R.truempfe(sp), herren = R.ARTEN[sp.art].herren.length * 4, tr = hand.filter((c) => t.includes(c)), rest = hand.filter((c) => !t.includes(c));
  let s = tr.reduce((x, c) => { const i = t.indexOf(c); return x + (i < 2 ? 4 : i < 4 ? 3.2 : i < herren ? 2.4 : c[1] === 'A' || c[1] === 'X' ? 1.9 : 1.5); }, 0);
  s += rest.filter((c) => c[1] === 'A').length * 1.6;
  const farben = R.FARBEN.filter((f) => f !== R.trumpffarbe(sp)), frei = farben.filter((f) => !rest.some((c) => c[0] === f)).length;
  return s + frei * 1.1;
}
/** Wenz und Geier: Unter oder Ober zählen viel, dazu Säue und was dahinter lückenlos kommt. */
function staerkeWenz(hand, sp) {
  const u = R.truempfe(sp).filter((c) => hand.includes(c));
  let s = u.reduce((x, c) => x + { E: 3.4, G: 2.7, H: 2, S: 1.6 }[c[0]], 0);
  for (const f of R.FARBEN) {
    const k = hand.filter((c) => R.gruppe(c, sp) === f); let sicher = 0;
    for (const w of R.farbreihe(sp)) { if (!k.includes(f + w)) break; sicher++; }
    s += sicher ? 1.9 + (sicher - 1) * 1.7 + (sicher > 1 ? (k.length - sicher) * 0.8 : 0) : 0;
    if (!sicher && k.length) s -= 0.5 + (k.includes(f + 'X') && k.length === 1 ? 0.6 : 0);
  }
  return u.length ? s : s - 6;
}
/** Kann diese Hand praktisch nicht mehr verlieren? Sehr vorsichtig gerechnet, so ein Blatt ist selten. */
function sicherAlles(hand, sp) {
  const t = R.truempfe(sp), tr = t.filter((c) => hand.includes(c)); let oben = 0;
  for (const c of t) { if (!hand.includes(c)) break; oben++; }
  // Wenz-Tout: höchstens ein fremder Unter, Solo-Tout: höchstens sechs fremde Trümpfe und davon keiner in den obersten vier
  if (sp.art.startsWith('wenz') ? oben < 2 || tr.length < 3 : oben < 4 || tr.length < 7) return false;
  return R.FARBEN.every((f) => {
    const k = hand.filter((c) => R.gruppe(c, sp) === f), reihe = R.farbreihe(sp); return k.every((c, i) => hand.includes(f + reihe[i]));
  });
}
/** Nur Unter oder nur Ober sind Trumpf, ohne Trumpffarbe. */
const wieWenz = (sp) => R.ARTEN[sp.art].herren.length === 1 && !R.trumpffarbe(sp);
const schwelle = (sp) => (!R.ARTEN[sp.art].allein ? P.sauspiel : R.ARTEN[sp.art].herren.length === 1 ? P.farbig : P.solo);
/** Alle spielbaren Spiele mit Abstand zur Schwelle, das beste zuerst. */
function plaene(hand, rules) {
  const l = [];
  for (const art of R.moeglich(hand, rules)) {
    const a = R.ARTEN[art];
    if (a.ruf) for (const f of R.rufbar(hand)) {
      const n = hand.filter((c) => c[0] === f && c[1] !== 'O' && c[1] !== 'U').length; // wenige Karten der Ruffarbe sind besser, eine Zehn dazu ist gefährdet
      l.push({ art, farbe: f, plus: staerkeTrumpf(hand, { art }) - P.sauspiel, rang: a.rang, fein: -n - (hand.includes(f + 'X') ? 0.5 : 0) });
    } else if (a.tout) {
      for (const farbe of a.trumpf === 'wahl' ? R.soloFarben(hand) : [undefined]) l.push({ art, farbe, plus: sicherAlles(hand, { art, farbe }) ? 20 : -30, rang: a.rang, fein: 0 });
    } else if (a.trumpf === 'wahl') for (const farbe of R.soloFarben(hand, art)) l.push({ art, farbe, plus: staerkeTrumpf(hand, { art, farbe }) - schwelle({ art }), rang: a.rang, fein: 0 });
    else l.push({ art, plus: staerkeWenz(hand, { art }) - P.wenz, rang: a.rang, fein: 0 });
  }
  // Alleinspiele bringen mehr. Reicht das Blatt dafür, gehen sie vor.
  const wert = (x) => (x.plus >= 0 ? 100 + x.rang * 10 : 0) + x.plus + x.fein * 0.1;
  return l.sort((x, y) => wert(y) - wert(x));
}

function ansage(v) {
  const o = v.optionen, gut = plaene(v.hand, v.rules).filter((p) => p.plus >= 0);
  if (o.abgeben) return { type: o.halten && gut.some((p) => p.rang >= v.duell.rang) ? 'halten' : 'abgeben' };
  if (o.spiele) return { type: gut.length ? 'spiele' : 'weiter' };
  const h = gut.filter((p) => o.hoeher.includes(p.art)).sort((x, y) => x.rang - y.rang)[0];
  return h ? { type: 'hoeher', art: h.art } : { type: 'weiter' };
}
function wahl(v) { const p = plaene(v.hand, v.rules).filter((x) => v.wahl.includes(x.art))[0]; return { type: 'spiel', art: p.art, farbe: p.farbe }; }

/* ---------- Kontra ---------- */
function kontra(v) {
  const sp = v.spiel, a = R.ARTEN[sp.art];
  if (wieWenz(sp)) return staerkeWenz(v.hand, sp) >= P.wenz + 0.5 && v.hand.filter((c) => c[1] === a.herren).length >= 2;
  if (a.allein) { const t = R.truempfe(sp); return staerkeTrumpf(v.hand, sp) >= P.kontraAllein && t.slice(0, 3).filter((c) => v.hand.includes(c)).length >= 2; }
  return staerkeTrumpf(v.hand, sp) >= P.kontra;
}
function retour(v) {
  const sp = v.spiel, voll = [...v.hand, ...v.stich.filter((x) => x.seat === v.seat).map((x) => x.karte)];
  if (wieWenz(sp)) return staerkeWenz(voll, sp) >= P.wenz + P.retour / 2;
  return staerkeTrumpf(voll, sp) >= schwelle(sp) + P.retour;
}

/* ---------- Karten spielen ---------- */

/** Mit welcher Wahrscheinlichkeit hat jemand mit m Karten mindestens eine von k Karten, wenn u Karten unbekannt sind? */
const hat = (k, m, u) => (k <= 0 || m <= 0 ? 0 : 1 - Math.pow(Math.max(0, 1 - k / u), m));

/** Was man am Tisch weiß: offene Karten, wer welche Farbe nicht mehr hat, wer zu wem gehört. */
function lage(v) {
  const sp = v.spiel, gelegt = [...v.alte.flat(), ...v.stich], weg = new Set([...v.hand, ...gelegt.map((x) => x.karte)]);
  const unbekannt = R.DECK.filter((c) => !weg.has(c)), leer = Array.from({ length: 4 }, () => new Set());
  for (const st of [...v.alte, v.stich]) if (st.length) { const g = R.gruppe(st[0].karte, sp); for (const x of st) if (R.gruppe(x.karte, sp) !== g) leer[x.seat].add(g); }
  // 1 = gehört zu mir, 0 = Gegner, dazwischen = noch offen
  const zu = [0, 1, 2, 3].map((i) => {
    if (i === v.seat) return 1;
    if (sp.art === 'ramsch') return 0;
    if (R.ARTEN[sp.art].allein) return v.seat === v.spieler ? 0 : i === v.spieler ? 0 : 1;
    const ichS = v.seat === v.spieler || v.ichPartner;
    if (v.ichPartner) return i === v.spieler ? 1 : 0;
    if (v.partner != null) return (i === v.spieler || i === v.partner) === ichS ? 1 : 0;
    if (i === v.spieler) return 0;
    if (v.kontra === i) return ichS ? 0 : 1; // Kontra gibt nur ein Gegner des Spielers
    const offen = [0, 1, 2, 3].filter((j) => j !== v.seat && j !== v.spieler && j !== v.kontra).length;
    return ichS ? 1 / offen : 1 - 1 / offen;
  });
  return { sp, unbekannt, leer, zu, ichS: v.seat === v.spieler || v.ichPartner };
}

/** Wie wahrscheinlich schlägt Platz i die Karte `beste`, wenn `erste` angespielt ist? */
function schlaegt(i, beste, erste, l, m) {
  const { sp, unbekannt, leer } = l, u = Math.max(1, unbekannt.length), g = R.gruppe(erste, sp), sticht = unbekannt.filter((c) => R.gewinner([erste, beste, c].slice(erste === beste ? 1 : 0), sp) === (erste === beste ? 1 : 2));
  const inG = unbekannt.filter((c) => R.gruppe(c, sp) === g).length, bed = sticht.filter((c) => R.gruppe(c, sp) === g).length, tr = sticht.length - bed;
  const ohne = leer[i].has(g) ? 1 : 1 - hat(inG, m, u);
  return Math.min(1, (leer[i].has(g) ? 0 : hat(bed, m, u)) + (leer[i].has('T') ? 0 : ohne * hat(tr, m, u)));
}

/** Was kostet es, diese Karte herzugeben? Hohe Trümpfe und blanke Säue holen später noch Stiche. */
function kosten(c, v, l) {
  const { sp, unbekannt } = l, a = R.AUGEN[c[1]];
  if (R.istTrumpf(c, sp)) { const drueber = unbekannt.filter((x) => R.istTrumpf(x, sp) && R.staerke(x, sp) > R.staerke(c, sp)).length; return 3 + 7 / (1 + drueber * 0.7) - (a > 9 ? 2 : 0); }
  const drueber = unbekannt.filter((x) => R.gruppe(x, sp) === c[0] && R.staerke(x, sp) > R.staerke(c, sp)).length;
  return drueber ? 0.4 : 3.5;
}

function spiele(v) {
  const l = lage(v), { sp, zu, unbekannt } = l, liegt = v.stich.map((x) => x.karte), moeglich = R.erlaubt(v.hand, liegt, sp, v.gesucht);
  if (moeglich.length === 1) return moeglich[0];
  const nach = [1, 2, 3].map((k) => (v.seat + k) % 4).slice(0, 3 - liegt.length), ramsch = sp.art === 'ramsch', tout = !!R.ARTEN[sp.art].tout;
  const offenT = unbekannt.filter((c) => R.istTrumpf(c, sp)).length, da = R.augen(liegt), ruf = sp.sau && sp.sau[0];
  let best = null;
  for (const c of moeglich) {
    const karten = [...liegt, c], w = R.gewinner(karten, sp), vorn = w === liegt.length ? v.seat : v.stich[w].seat, erste = karten[0];
    // Wer bekommt den Stich am Ende? Nacheinander kann ihn jeder, der noch kommt, übernehmen.
    let meins = zu[vorn], ich = vorn === v.seat ? 1 : 0;
    for (const i of nach) { const p = schlaegt(i, karten[w], erste, l, v.anzahl[i]) * (zu[i] > 0.5 ? 0.45 : 0.85); meins = meins * (1 - p) + zu[i] * p; ich *= 1 - p; }
    const punkte = da + R.AUGEN[c[1]] + nach.length * (liegt.length ? 3 : 3.5);
    let s;
    if (ramsch) s = -ich * (punkte + 4) + (1 - ich) * (R.AUGEN[c[1]] + (R.istTrumpf(c, sp) ? R.staerke(c, sp) - 84 : R.staerke(c, sp)) * 0.25);
    else if (tout) s = v.seat === v.spieler ? ich * 50 - kosten(c, v, l) * 0.2 : (1 - meins) * -30 + meins * 30 - kosten(c, v, l) * 0.3;
    else s = (2 * meins - 1) * punkte - kosten(c, v, l) * 0.75 + ich * 1.5;
    if (!liegt.length && !ramsch) {
      const T = R.istTrumpf(c, sp), gegnerT = nach.some((i) => zu[i] < 0.5 && !l.leer[i].has('T'));
      if (l.ichS) { if (T && offenT && gegnerT) s += v.stichNr <= 4 ? 9 : 5; } // Spieler und Partner ziehen Trumpf
      else {
        if (T) s -= 5;
        if (ruf && !v.gesucht && R.gruppe(c, sp) === ruf) s += 12 - R.AUGEN[c[1]] * 0.4; // Gegner suchen die gerufene Sau
        if (R.ARTEN[sp.art].allein && !T && c[1] !== 'A') s += 1;
      }
    }
    s += Math.random() * 0.05;
    if (!best || s > best.s) best = { c, s };
  }
  return best.c;
}

function decide(v) {
  const dran = v.turn === v.seat;
  if (v.phase === 'spielende') return v.ready.includes(v.seat) ? null : { type: 'ready' };
  if (v.phase === 'ansage') return dran ? ansage(v) : null;
  if (v.phase === 'wahl') return dran ? wahl(v) : null;
  if (v.phase === 'pause') return v.darfRetour ? { type: retour(v) ? 'retour' : 'passt' } : v.darfKontra && kontra(v) ? { type: 'kontra' } : null;
  if (v.phase === 'spiel') return dran ? { type: 'karte', karte: spiele(v) } : null;
  return null;
}

module.exports = { decide, P };
