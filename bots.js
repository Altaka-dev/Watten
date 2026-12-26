'use strict';
/*
 * Bots. Ein Bot bekommt nur game.view(platz), also genau das, was ein Mensch an diesem Platz sieht.
 * decide() liefert eine Aktion oder null (nichts zu tun).
 */
const { strength, isKritisch, teamOf, SUITS } = require('./engine');
const R = require('./public/regeln');
const RANKS = R.WERTE;

const NAMES = ['Bot Xaver', 'Bot Zenzi', 'Bot Korbi', 'Bot Resi'];
const chance = (p) => Math.random() < p;

/** Geschätzte Stichzahl einer Karte (0 bis 1). */
function cardWorth(card, trumpf, schlag, n, r) {
  const s = strength(card, null, trumpf, schlag, r);
  let w;
  if (s >= 1000) w = 0.97;
  else if (s >= 998) w = 0.92;
  else if (s === 950) w = 0.95;
  else if (s === 900) w = r && r.krit === 'ohne' ? 0.94 : 0.85;
  else if (s === 800) w = 0.66;
  else if (s >= 700) w = 0.22 + 0.04 * (s - 700);
  else w = { A: 0.24, K: 0.16, O: 0.1 }[card[1]] || 0.04;
  return n === 2 ? w + (1 - w) * 0.32 : w; // zu zweit sind weniger starke Karten im Spiel
}
const handWorth = (hand, trumpf, schlag, n, r) => hand.reduce((x, c) => x + cardWorth(c, trumpf, schlag, n, r), 0);

/** Beste Ansage aus der eigenen Hand. Ist der andere Teil noch offen, wird über ihn gemittelt. */
function bestSchlag(hand, n, r) {
  const may = r && r.krit === 'weli' ? hand.filter((c) => c !== R.WELI) : hand;
  return best(may, (c) => SUITS.reduce((x, s) => x + handWorth(hand, s, c[1], n, r), 0) / SUITS.length);
}
function bestTrumpf(hand, schlag, n, r) {
  return best(hand, (c) => handWorth(hand, c[0], schlag, n, r));
}
function best(list, f) {
  let top = null;
  for (const c of list) { const v = f(c); if (!top || v > top.v) top = { c, v }; }
  return top;
}
function trumpfOutlook(hand, n, r) {
  const ranks = RANKS.filter((x) => x !== '6'); // Der Weli ist nur selten Schlag
  return ranks.reduce((x, k) => x + bestTrumpf(hand, k, n, r).v, 0) / ranks.length;
}

/** Wert der Zeichen, die sich der Bot von einem Spieler gemerkt hat (in Stichen). */
const signWorth = (k) => (k ? k.krit.length * 0.94 + (k.haubi ? 0.85 : 0) + k.schlaege * 0.62 : 0);
/** Stärkste gedeutete Karte eines Spielers. */
function signPower(k) {
  if (!k) return 0;
  if (k.krit.length) return { max: 1000, bell: 999, spitz: 998 }[['max', 'bell', 'spitz'].find((x) => k.krit.includes(x))];
  return k.haubi ? 900 : k.schlaege ? 800 : 0;
}

function choosePlay(v, intel = {}, auftrag = null) {
  const power = (c, led) => strength(c, led, v.trumpf, v.schlag, v.rules);
  const cheap = (list) => list.slice().sort((a, b) => power(a, null) - power(b, null) || RANKS.indexOf(a[1]) - RANKS.indexOf(b[1]));
  const cards = cheap(v.legal);
  const strong = cards[cards.length - 1];
  const partner = v.n === 4 ? (v.seat + 2) % 4 : null;
  const pal = partner === null ? 0 : signPower(intel[partner]);
  // Absprache mit dem Partner für diesen Stich
  const palLiegt = v.trick.some((t) => t.seat === partner);
  if (auftrag === 'spar' && !palLiegt) return cards[0];
  if (auftrag === 'mach') {
    // Holen, aber nicht mehr hergeben als nötig: die kleinste Karte, die wahrscheinlich reicht
    const ls = v.trick.length ? v.trick[0].card[0] : null, hoch = Math.max(0, ...v.trick.map((t) => power(t.card, ls)));
    const holt = cards.filter((c) => power(c, ls) > hoch).sort((a, b) => power(a, ls) - power(b, ls));
    if (v.trick.length && !holt.length) return cards[0];
    if (v.trick.length === v.n - 1) return holt[0];
    return holt.find((c) => power(c, ls) >= 800) || holt[holt.length - 1] || strong;
  }
  if (!v.trick.length) {
    // Partner hat etwas Starkes gedeutet und ich nicht: klein anspielen und ihn machen lassen
    if (pal >= 900 && power(strong, null) < 900 && !(v.trickNo === 1 && cards.includes(v.haubi))) return cards[0];
    const haubi = v.haubi;
    if (v.trickNo === 1 && cards.includes(haubi) && !isKritisch(haubi, v.rules)) return haubi; // Trumpf-Oder zieht Trümpfe
    const mine = v.tricksWon[teamOf(v.seat)], theirs = v.tricksWon[1 - teamOf(v.seat)];
    if (mine === 2 || theirs === 2 || power(strong, null) >= 900) return strong;
    const side = cards.filter((c) => power(c, null) < 700);
    return side.length ? side[side.length - 1] : cards[0];
  }
  const led = v.trick[0].card[0];
  const top = v.trick.reduce((a, b) => (power(b.card, led) > power(a.card, led) ? b : a));
  const last = v.trick.length === v.n - 1;
  const need = power(top.card, led);
  if (teamOf(top.seat) === teamOf(v.seat) && (last || need >= 800)) return cards[0]; // Partner hat den Stich
  // Partner kommt noch dran und kann den Stich laut Zeichen holen
  if (v.trick.length === 1 && teamOf(top.seat) !== teamOf(v.seat) && pal > Math.max(need, 799) && power(strong, led) < 998) return cards[0];
  const winners = cards.filter((c) => power(c, led) > need);
  if (!winners.length) return cards[0];
  const byLed = winners.sort((a, b) => power(a, led) - power(b, led));
  if (last) return byLed[0];
  return byLed.find((c) => power(c, led) >= 700) || byLed[byLed.length - 1];
}

/**
 * v: Sicht des Spielers. partnerHuman: Ein verbundener Mensch im Team trifft die Teamentscheidungen.
 * memo: Notizzettel des Bots für die laufende Runde.
 */
function decide(v, { partnerHuman = false, memo = {}, intel = {}, auftrag = null } = {}) {
  const me = v.seat, team = teamOf(me), n = v.n;
  if (memo.round !== v.roundNo) { for (const k of Object.keys(memo)) delete memo[k]; memo.round = v.roundNo; }
  const mine = v.turn === me;

  // Eigene erwartete Stiche plus grober Anteil des Partners, minus was zum Sieg noch fehlt
  const margin = () => {
    const own = handWorth(v.hand, v.trumpf, v.schlag, n, v.rules);
    const left = v.hand.length || 1;
    let left0 = 0.2;
    if (n !== 4) return own + v.tricksWon[team] - 3;
    if (intel[(me + 2) % 4]?.nix) left0 = 0.04; // Partner schaut nach oben: Er hat nichts
    const pal = signWorth(intel[(me + 2) % 4]), foes = signWorth(intel[(me + 1) % 4]) + signWorth(intel[(me + 3) % 4]);
    return own + Math.max(left * left0, pal + left * 0.08) - foes * 0.45 + v.tricksWon[team] - 3;
  };

  switch (v.phase) {
    case 'cut': return mine ? { type: 'cut', pos: 1 + Math.floor(Math.random() * (v.deckCount - 1)) } : null;
    case 'peek': return mine ? { type: v.peek.kritisch ? 'take' : 'leave' } : null;
    case 'schlag':
    case 'trumpf': {
      const outlook = () => (v.phase === 'trumpf' && me === v.trumpfSeat ? bestTrumpf(v.hand, v.schlag, n, v.rules).v : me === v.schlagSeat ? bestSchlag(v.hand, n, v.rules).v : trumpfOutlook(v.hand, n, v.rules));
      const weak = n === 4 ? 1.35 : 2.35;
      if (v.offer) {
        if (v.offer.to !== me) return null;
        if (v.offer.type === 'schoenere') {
          const yes = outlook() < weak + 0.25 && (memo.again = (memo.again || 0) + 1) <= 3;
          return { type: yes ? 'accept' : 'decline' };
        }
        const now = outlook(), other = me === v.schlagSeat ? trumpfOutlook(v.hand, n, v.rules) : bestSchlag(v.hand, n, v.rules).v;
        const yes = other > now && (memo.swap = (memo.swap || 0) + 1) <= 2;
        return { type: yes ? 'accept' : 'decline' };
      }
      if (me !== v.schlagSeat && me !== v.trumpfSeat) return null;
      if (!memo.offered && v.offers.includes('schoenere') && outlook() < weak && chance(0.7)) {
        memo.offered = true;
        return { type: 'offer', offer: 'schoenere' };
      }
      if (!mine) return null;
      return v.phase === 'schlag' ? { type: 'schlag', card: bestSchlag(v.hand, n, v.rules).c } : { type: 'trumpf', card: bestTrumpf(v.hand, v.schlag, n, v.rules).c };
    }
    case 'gestrichen':
      if (v.deciding !== team || partnerHuman) return null;
      // Beim Gehen gewinnt der Gegner die Partie, wenn er selbst schon bei 13 steht
      return { type: 'decide', play: margin() > -0.75 || v.score[1 - team] >= v.rules.gestrichenFrom };
    case 'play':
      if (v.bid) {
        if (v.bid.team === team || partnerHuman) return null;
        return { type: margin() > -0.55 || v.score[1 - team] + v.value >= v.rules.target ? 'hold' : 'fold' };
      }
      if (!mine) return null;
      if (v.canRaise && memo.asked !== v.trickNo) {
        memo.asked = v.trickNo;
        if (v.value < 6 && margin() > 0.45 && chance(0.6)) return { type: 'raise' };
      }
      return { type: 'play', card: choosePlay(v, intel, auftrag) };
    case 'roundEnd':
    case 'gameEnd': return v.ready.includes(me) ? null : { type: 'ready' };
    default: return null;
  }
}

/** Antwort auf „Wie gut bist du aufgestellt?“: 0 gut, 1 geht so, 2 schlecht. */
function rate(v) {
  const own = handWorth(v.hand, v.trumpf, v.schlag, v.n, v.rules), need = Math.max(1, 3 - v.tricksWon[teamOf(v.seat)]);
  return own >= need * 0.72 ? 0 : own >= need * 0.38 ? 1 : 2;
}

/** Antwort auf „Kannst du?“: Habe ich eine Karte, die diesen Stich wahrscheinlich holt? */
function kann(v) {
  const led = v.trick.length ? v.trick[0].card[0] : null, p = (c) => strength(c, led || c[0], v.trumpf, v.schlag, v.rules);
  const hoch = Math.max(0, ...v.trick.map((t) => p(t.card)));
  // Beim Partner als Letztem reicht jede höhere Karte, sonst muss es mindestens ein Schlag sein
  const erlaubt = v.legal.length ? v.legal : v.hand;
  return erlaubt.some((c) => p(c) > hoch && (v.trick.length === v.n - 1 || p(c) >= 800));
}

module.exports = { decide, rate, kann, NAMES };
