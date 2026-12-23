'use strict';
/*
 * Regelwerk für Bayerisches Watten. Läuft ausschließlich auf dem Server.
 *
 * Zu viert: Plätze 0-3 im Uhrzeigersinn, Teams: Plätze 0+2 gegen 1+3.
 * Zu zweit: Plätze 0 und 1, jeder ist sein eigenes Team. Sonst gelten dieselben Regeln.
 * Farben: E Eichel, G Laub, H Herz, S Schell
 * Werte:  7 8 9 X(10) U O K A(Sau)
 */
const crypto = require('crypto');

const SUITS = ['E', 'G', 'H', 'S'];
const RANKS = ['7', '8', '9', 'X', 'U', 'O', 'K', 'A']; // aufsteigend
const KRITISCHE = ['HK', 'S7', 'E7'];                   // Max, Bell, Spitz: absteigend

// Hier lassen sich die Hausregeln an einer Stelle ändern.
const RULES = {
  target: 15,            // Punkte zum Sieg
  gestrichenFrom: 13,    // ab hier ist ein Team gestrichen
  baseValue: 2,          // normaler Rundenwert
  gestrichenPlay: 3,     // Rundenwert, wenn das gestrichene Team spielt
  gestrichenFold: 2,     // Punkte für den Gegner, wenn es geht
  tricksToWin: 3,
  bummerl: 2,            // Standard: Wer zuerst 2 Bummerl hat, verliert (0: endlos)
  maxBummerl: 10,
};

const TIMES = { peek: 5000, trick: 2200, round: 20000 };

class RuleError extends Error {}
const fail = (m) => { throw new RuleError(m); };

const teamOf = (seat) => seat % 2;
const isKritisch = (c) => KRITISCHE.includes(c);
const newDeck = () => SUITS.flatMap((s) => RANKS.map((r) => s + r));

function shuffle(deck, randomInt = crypto.randomInt) {
  const d = deck.slice();
  for (let i = d.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

/** Stärke einer Karte im Stich. Bei Gleichstand gewinnt die zuerst gespielte. */
function strength(card, ledSuit, trumpf, schlag) {
  const k = KRITISCHE.indexOf(card);
  if (k >= 0) return 1000 - k;
  const [s, r] = card;
  if (s === trumpf && r === schlag) return 900;  // Haubi
  if (r === schlag) return 800;                  // übrige Schläge
  if (s === trumpf) return 700 + RANKS.indexOf(r);
  if (s === ledSuit) return 100 + RANKS.indexOf(r);
  return 0;
}

function trickWinner(trick, trumpf, schlag) {
  const led = trick[0].card[0];
  let best = trick[0];
  for (const t of trick.slice(1)) {
    if (strength(t.card, led, trumpf, schlag) > strength(best.card, led, trumpf, schlag)) best = t;
  }
  return best.seat;
}

/** Trumpf-Oder: Nur wenn der Haubi den ersten Stich eröffnet. Sonst freie Kartenwahl. */
function legalCards(hand, trick, isFirstTrick, trumpf, schlag) {
  if (isFirstTrick && trick.length > 0 && trick[0].card === trumpf + schlag) {
    const must = hand.filter((c) => c[0] === trumpf || isKritisch(c));
    if (must.length) return must;
  }
  return hand.slice();
}

class Game {
  constructor(opts = {}) {
    this.randomInt = opts.randomInt || crypto.randomInt;
    this.n = opts.players === 2 ? 2 : 4;
    this.score = [0, 0];
    this.bummerl = [0, 0];                                // verlorene Partien je Team
    this.bummerlTarget = opts.bummerl ?? RULES.bummerl;   // 0: endlos
    this.gameNo = 1;
    this.roundNo = 0;
    this.events = [];
    this.timer = null; // { ms }: Der Server ruft nach Ablauf tick() auf
    this.dealer = opts.dealer ?? this.randomInt(this.n);
    this.startRound();
  }

  /** Zum Speichern und Wiederherstellen nach einem Neustart des Servers. */
  toJSON() {
    const { randomInt, events, ready, ...rest } = this;
    return { ...rest, ready: [...ready] };
  }

  static fromJSON(d) {
    return Object.assign(Object.create(Game.prototype), d, { randomInt: crypto.randomInt, events: [], ready: new Set(d.ready) });
  }

  emit(t, data = {}) { this.events.push({ t, ...data }); }
  takeEvents() { const e = this.events; this.events = []; return e; }

  get abheber() { return (this.dealer + this.n - 1) % this.n; }   // rechts vom Geber
  get vorhand() { return (this.dealer + 1) % this.n; }   // links vom Geber
  isGestrichen(team) { return this.score[team] >= RULES.gestrichenFrom; }

  startRound() {
    this.roundNo++;
    this.deck = shuffle(newDeck(), this.randomInt);
    this.hands = Array.from({ length: this.n }, () => []);
    this.taken = this.hands.map(() => 0);
    this.schlag = null;
    this.trumpf = null;
    this.trick = [];
    this.trickNo = 1;
    this.tricksWon = [0, 0];
    this.value = RULES.baseValue;
    this.bid = null;            // { team, seat, value } offenes Gebot
    this.raiseRight = null;     // Team, das als nächstes erhöhen darf (null: beide)
    this.bidding = true;
    this.deciding = [];         // gestrichene Teams, die noch entscheiden müssen
    this.peek = null;
    this.lifted = 0;
    this.result = null;
    this.ready = new Set();
    this.lastWinner = null;
    this.schlagSeat = this.vorhand;  // wer den Schlag ansagt (Schlagtausch dreht das um)
    this.trumpfSeat = this.dealer;   // wer den Trumpf ansagt
    this.offer = null;               // { type: 'tausch' | 'schoenere', from, to }
    this.declined = { tausch: false, schoenere: false };
    this.phase = 'cut';
    this.turn = this.abheber;
    this.timer = null;
    this.emit('shuffle');
  }

  /* ---------- Aktionen ---------- */

  act(seat, a) {
    if (!a || typeof a.type !== 'string') fail('Unbekannte Aktion.');
    switch (a.type) {
      case 'cut': return this.cut(seat, a.pos);
      case 'skipCut': return this.skipCut(seat);
      case 'take': return this.resolvePeek(seat, true);
      case 'leave': return this.resolvePeek(seat, false);
      case 'schlag': return this.saySchlag(seat, a.card);
      case 'trumpf': return this.sayTrumpf(seat, a.card);
      case 'offer': return this.makeOffer(seat, a.offer);
      case 'accept': return this.answerOffer(seat, true);
      case 'decline': return this.answerOffer(seat, false);
      case 'throwIn': return this.throwIn(seat);
      case 'decide': return this.decide(seat, a.play);
      case 'play': return this.play(seat, a.card);
      case 'raise': return this.raise(seat);
      case 'hold': return this.answer(seat, true);
      case 'fold': return this.answer(seat, false);
      case 'ready': return this.setReady(seat);
      default: fail('Unbekannte Aktion.');
    }
  }

  need(phase, seat) {
    if (this.phase !== phase) fail('Das geht gerade nicht.');
    if (seat !== undefined && this.turn !== seat) fail('Du bist nicht dran.');
  }

  /* ---------- Abheben ---------- */

  cut(seat, pos) {
    this.need('cut', seat);
    if (!Number.isInteger(pos) || pos < 1 || pos >= this.deck.length) fail('Hier kann man nicht abheben.');
    this.lifted = pos;
    this.peek = this.deck[pos - 1]; // unterste Karte des abgehobenen Packerls
    this.phase = 'peek';
    this.timer = isKritisch(this.peek) ? null : { ms: TIMES.peek };
    this.emit('cut', { seat, pos });
  }

  skipCut(seat) {
    this.need('cut', seat);
    this.emit('skipCut', { seat });
    this.deal();
  }

  resolvePeek(seat, take) {
    this.need('peek', seat);
    const found = isKritisch(this.peek);
    if (take && !found) fail('Das ist keine Kritische.');
    const top = this.deck.slice(0, this.lifted);
    const rest = this.deck.slice(this.lifted);
    if (take) {
      this.hands[seat].push(top.pop());
      this.taken[seat]++;
    }
    this.deck = rest.concat(top);
    this.emit('peekEnd', { seat, took: take, found });
    this.peek = null;
    this.lifted = 0;
    this.timer = null;
    const left = 3 - this.taken.reduce((x, y) => x + y, 0);
    if (!found || left === 0) return this.deal();
    this.phase = 'cut';
    this.turn = seat === this.abheber ? this.dealer : this.abheber;
  }

  /* ---------- Austeilen und Ansagen ---------- */

  deal() {
    const packets = [];
    for (const size of [3, 2]) {
      for (let i = 1; i <= this.n; i++) {
        const seat = (this.dealer + i) % this.n;
        // Genommene Kritische ersetzen die ersten Karten der Hand.
        const n = size === 3 ? 3 - this.taken[seat] : 5 - this.hands[seat].length;
        if (n > 0) this.hands[seat].push(...this.deck.splice(0, n));
        packets.push({ seat, n });
      }
    }
    this.emit('deal', { packets });
    this.phase = 'schlag';
    this.turn = this.schlagSeat;
  }

  /*
   * Schlagtausch und Schönere: nur die zwei Ansager, beliebig oft, bis einer ablehnt.
   * Möglich, bis Schlag und Trumpf angesagt sind. Wird nach der Schlag-Ansage angenommen, wird der Schlag neu angesagt.
   */

  get announcing() { return this.phase === 'schlag' || this.phase === 'trumpf'; }

  isAnsager(seat) { return seat === this.schlagSeat || seat === this.trumpfSeat; }

  makeOffer(seat, type) {
    if (!this.announcing) fail('Das geht gerade nicht.');
    if (!this.isAnsager(seat)) fail('Das dürfen nur die zwei Ansager.');
    if (!Object.hasOwn(this.declined, String(type))) fail('Unbekannte Aktion.');
    if (this.offer) fail('Es gibt schon ein offenes Angebot.');
    if (this.declined[type]) fail('Das wurde in dieser Runde schon abgelehnt.');
    this.offer = { type, from: seat, to: seat === this.schlagSeat ? this.trumpfSeat : this.schlagSeat };
    this.emit('offer', { seat, offer: type });
  }

  answerOffer(seat, yes) {
    if (!this.announcing || !this.offer || this.offer.to !== seat) fail('Du musst gerade kein Angebot beantworten.');
    const { type } = this.offer;
    this.offer = null;
    this.emit('answer', { seat, offer: type, yes });
    if (!yes) { this.declined[type] = true; return; }
    if (type === 'tausch') {
      [this.schlagSeat, this.trumpfSeat] = [this.trumpfSeat, this.schlagSeat];
    } else {
      // Schönere: Beide Blätter zurück ins Deck, mischen, je fünf neue Karten.
      const seats = [this.schlagSeat, this.trumpfSeat];
      for (const s of seats) { this.deck.push(...this.hands[s]); this.hands[s] = []; this.taken[s] = 0; }
      this.deck = shuffle(this.deck, this.randomInt);
      for (const s of seats) this.hands[s] = this.deck.splice(0, 5);
      this.emit('schoenere', { packets: seats.map((s) => ({ seat: s, n: 5 })) });
    }
    this.schlag = null;
    this.phase = 'schlag';
    this.turn = this.schlagSeat;
  }

  /* Angesagt wird mit einer Karte aus der eigenen Hand. Welche es war, erfährt niemand. */

  saySchlag(seat, card) {
    this.need('schlag', seat);
    if (this.offer) fail('Erst muss das Angebot beantwortet werden.');
    if (!this.hands[seat].includes(card)) fail('Du kannst nur ansagen, was du auf der Hand hast.');
    this.schlag = card[1];
    this.emit('schlag', { seat, rank: this.schlag });
    this.phase = 'trumpf';
    this.turn = this.trumpfSeat;
  }

  sayTrumpf(seat, card) {
    this.need('trumpf', seat);
    if (this.offer) fail('Erst muss das Angebot beantwortet werden.');
    if (!this.hands[seat].includes(card)) fail('Du kannst nur ansagen, was du auf der Hand hast.');
    this.emit('trumpf', { seat, suit: card[0] });
    this.setTrumpf(card[0]);
  }

  setTrumpf(suit) {
    this.trumpf = suit;
    const first = teamOf(this.vorhand);
    this.deciding = [first, 1 - first].filter((t) => this.isGestrichen(t));
    if (this.deciding.length) {
      this.phase = 'gestrichen';
      this.turn = null;
    } else this.beginPlay();
  }

  decide(seat, play) {
    this.need('gestrichen');
    const team = teamOf(seat);
    if (this.deciding[0] !== team) fail('Dein Team muss gerade nicht entscheiden.');
    if (typeof play !== 'boolean') fail('Unbekannte Aktion.');
    this.emit('decide', { seat, play });
    if (!play) return this.endRound(1 - team, RULES.gestrichenFold, 'gestrichenFold', seat);
    this.deciding.shift();
    if (!this.deciding.length) {
      this.value = RULES.gestrichenPlay;
      this.bidding = false;
      this.beginPlay();
    }
  }

  beginPlay() {
    this.phase = 'play';
    this.turn = this.vorhand;
  }

  /* ---------- Ausspielen ---------- */

  play(seat, card) {
    this.need('play', seat);
    if (this.bid) fail('Erst muss das Gebot beantwortet werden.');
    const hand = this.hands[seat];
    if (!hand.includes(card)) fail('Diese Karte hast du nicht.');
    if (!this.legal(seat).includes(card)) fail('Trumpf oder Kritisch: Du musst Trumpf oder eine Kritische spielen.');
    hand.splice(hand.indexOf(card), 1);
    this.trick.push({ seat, card });
    const oder = this.trickNo === 1 && this.trick.length === 1 && card === this.trumpf + this.schlag;
    this.emit('play', { seat, card, oder });
    if (this.trick.length < this.n) {
      this.turn = (seat + 1) % this.n;
      return;
    }
    const w = trickWinner(this.trick, this.trumpf, this.schlag);
    this.tricksWon[teamOf(w)]++;
    this.lastWinner = w;
    this.emit('trick', { seat: w });
    this.phase = 'trickEnd';
    this.turn = null;
    this.timer = { ms: TIMES.trick };
  }

  legal(seat) {
    return legalCards(this.hands[seat], this.trick, this.trickNo === 1, this.trumpf, this.schlag);
  }

  /* ---------- Bieten ---------- */

  canRaise(seat) {
    return this.phase === 'play' && this.bidding && !this.bid &&
      (this.raiseRight === null || this.raiseRight === teamOf(seat));
  }

  raise(seat) {
    if (!this.canRaise(seat)) fail('Du kannst gerade nicht bieten.');
    this.bid = { seat, team: teamOf(seat), value: this.value + 1 };
    this.emit('raise', { seat, value: this.bid.value });
  }

  answer(seat, hold) {
    if (this.phase !== 'play' || !this.bid) fail('Es gibt kein offenes Gebot.');
    if (this.bid.team === teamOf(seat)) fail('Die Gegner müssen antworten.');
    if (!hold) {
      this.emit('fold', { seat });
      return this.endRound(this.bid.team, this.value, 'fold', seat);
    }
    this.value = this.bid.value;
    this.raiseRight = teamOf(seat);
    this.bid = null;
    this.emit('hold', { seat, value: this.value });
  }

  /* ---------- Hinschmeißen ---------- */

  canThrowIn() { return this.phase === 'play' && !this.bid; }

  throwIn(seat) {
    if (!this.canThrowIn()) fail('Du kannst gerade nicht hinschmeißen.');
    this.emit('throwIn', { seat });
    this.endRound(1 - teamOf(seat), this.value, 'throwIn', seat);
  }

  /* ---------- Rundenende ---------- */

  endRound(team, points, reason, seat = null) {
    this.score[team] += points;
    this.result = { team, points, reason, seat };
    this.bid = null;
    this.turn = null;
    // roundEnd: nächste Runde, gameEnd: Partie aus (Bummerl), gameOver: ganzes Spiel aus
    this.phase = 'roundEnd';
    if (this.score[team] >= RULES.target) {
      const loser = 1 - team;
      this.bummerl[loser]++;
      this.emit('partie', { team });
      this.phase = this.bummerlTarget && this.bummerl[loser] >= this.bummerlTarget ? 'gameOver' : 'gameEnd';
    }
    this.timer = this.phase === 'gameOver' ? null : { ms: TIMES.round };
    this.emit('roundEnd', { team, points });
  }

  setReady(seat) {
    if (this.phase !== 'roundEnd' && this.phase !== 'gameEnd') fail('Das geht gerade nicht.');
    this.ready.add(seat);
    if (this.ready.size === this.n) this.nextRound();
  }

  nextRound() {
    if (this.phase === 'gameEnd') {
      this.score = [0, 0];
      this.gameNo++;
    }
    this.dealer = (this.dealer + 1) % this.n;
    this.startRound();
  }

  /** Wird vom Server nach Ablauf von this.timer aufgerufen. */
  tick() {
    this.timer = null;
    if (this.phase === 'peek') return this.resolvePeek(this.turn, false);
    if (this.phase === 'roundEnd' || this.phase === 'gameEnd') return this.nextRound();
    if (this.phase === 'trickEnd') {
      const w = this.lastWinner;
      this.emit('collect', { seat: w });
      this.trick = [];
      if (this.tricksWon[teamOf(w)] >= RULES.tricksToWin) {
        return this.endRound(teamOf(w), this.value, 'tricks');
      }
      this.trickNo++;
      this.phase = 'play';
      this.turn = w;
    }
  }

  /**
   * Zu viert sehen die zwei, die nichts ansagen, ihr Blatt erst, wenn Schlag und Trumpf feststehen.
   * Ausnahme: Kritische, die sie beim Abheben selbst genommen haben, kennen sie schon. Sie liegen vorne in der Hand.
   */
  visibleHand(seat) {
    const h = this.hands[seat];
    return this.announcing && !this.isAnsager(seat) ? h.slice(0, this.taken[seat]) : h.slice();
  }

  /* ---------- Sicht eines Spielers: enthält niemals fremde Karten ---------- */

  view(seat) {
    const mine = this.turn === seat;
    return {
      n: this.n, phase: this.phase, roundNo: this.roundNo, seat,
      dealer: this.dealer, abheber: this.abheber, vorhand: this.vorhand, turn: this.turn,
      hand: this.visibleHand(seat),
      hidden: this.hands[seat].length - this.visibleHand(seat).length,
      counts: this.hands.map((h) => h.length),
      taken: this.taken.slice(),
      deckCount: this.deck.length, lifted: this.lifted,
      peek: this.phase === 'peek' && mine ? { card: this.peek, kritisch: isKritisch(this.peek) } : null,
      schlag: this.schlag, trumpf: this.trumpf,
      trick: this.trick.slice(), trickNo: this.trickNo, tricksWon: this.tricksWon.slice(),
      winner: this.phase === 'trickEnd' ? this.lastWinner : null,
      legal: this.phase === 'play' && mine && !this.bid ? this.legal(seat) : [],
      value: this.value, bid: this.bid, bidding: this.bidding, canRaise: this.canRaise(seat),
      deciding: this.phase === 'gestrichen' ? this.deciding[0] : null,
      gestrichen: [this.isGestrichen(0), this.isGestrichen(1)],
      schlagSeat: this.schlagSeat, trumpfSeat: this.trumpfSeat, offer: this.offer,
      offers: this.announcing && !this.offer && this.isAnsager(seat) ? Object.keys(this.declined).filter((t) => !this.declined[t]) : [],
      canThrowIn: this.canThrowIn(),
      score: this.score.slice(), bummerl: this.bummerl.slice(), bummerlTarget: this.bummerlTarget, gameNo: this.gameNo,
      result: this.result, ready: [...this.ready],
      rules: RULES,
    };
  }
}

module.exports = { Game, RuleError, RULES, TIMES, SUITS, RANKS, KRITISCHE, newDeck, shuffle, strength, trickWinner, legalCards, teamOf, isKritisch };
