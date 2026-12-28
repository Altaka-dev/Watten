'use strict';
/*
 * Stich-Ansage-Spiel: Ablauf einer Partie. Reines Regelwerk ohne Netzwerk.
 * Phasen: 'trumpfwahl' (Geber wählt nach einem Zauberer), 'ansage', 'spiel', 'stichende' (Stich liegt noch da),
 * 'rundenende' (Punktetabelle), 'gameOver'.
 */
const crypto = require('crypto');
const R = require('../public/stiche-regeln');
const { RuleError } = require('../engine');

const ZEIT = { stich: 1300, runde: 40_000 }; // danach geht es von selbst weiter
const soll = (ok, text) => { if (!ok) throw new RuleError(text); };
function mischen(cards) {
  const a = cards.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const leer = (n, x) => Array(n).fill(x);

class Game {
  /** deck: feste Kartenreihenfolge nur für Tests. Ausgeteilt wird jedem am Stück ab links vom Geber, danach kommt die Trumpfkarte. */
  constructor({ players, rules, geber, deck, runde } = {}) {
    soll(Number.isInteger(players) && players >= R.MIN && players <= R.MAX, 'Das Spiel geht mit drei bis sechs Spielern.');
    this.n = players;
    this.rules = R.pruefen(rules);
    this.runden = R.runden(players, this.rules);
    this.runde = (runde || 1) - 1;
    this.geber = ((geber ?? crypto.randomInt(players)) + players - 1) % players;
    this.stand = leer(players, 0);
    this.verlauf = [];                // je Runde [Ansagen, Stiche]; die Punkte ergeben sich daraus
    this.sieger = null;
    this.events = [];
    this.timer = null;
    this.austeilen(deck);
  }

  toJSON() { const { events, ...rest } = this; return rest; }
  static fromJSON(d) { return Object.assign(Object.create(Game.prototype), d, { events: [], rules: R.pruefen(d.rules) }); }
  takeEvents() { const e = this.events; this.events = []; return e; }
  dabei() { return true; }            // hier scheidet niemand aus

  get offen() { return this.rules.ansage === 'offen'; }
  get blind() { return this.rules.hellsehen && this.runde === 1; }
  links(i) { return (i + 1) % this.n; }

  austeilen(deck) {
    this.runde++;
    this.geber = this.links(this.geber);
    const karten = deck ? deck.slice() : mischen(R.DECK);
    this.haende = leer(this.n, null);
    for (let k = 1; k <= this.n; k++) this.haende[(this.geber + k) % this.n] = karten.splice(0, this.runde);
    this.trumpfkarte = karten[0] || null; // sind alle Karten verteilt, gibt es keinen Trumpf
    this.trumpf = this.trumpfkarte && R.istZahl(this.trumpfkarte) ? this.trumpfkarte[0] : null;
    this.ansagen = leer(this.n, null);
    this.stiche = leer(this.n, 0);
    this.stich = [];                  // [{ seat, karte }] in Spielreihenfolge
    this.gespielt = [];               // alle Karten dieser Runde, die schon offen lagen
    this.gewinner = null;
    this.letzter = null;              // der zuletzt abgeräumte Stich zum Nachschauen
    this.ready = [];
    this.timer = null;
    this.events.push({ t: 'austeilen', runde: this.runde, geber: this.geber, trumpfkarte: this.trumpfkarte });
    if (this.trumpfkarte && this.trumpfkarte[0] === 'Z') { this.phase = 'trumpfwahl'; this.turn = this.geber; } else this.ansagePhase();
  }

  ansagePhase() { this.phase = 'ansage'; this.turn = this.offen ? this.links(this.geber) : null; }

  act(seat, a) {
    soll(a && typeof a === 'object', 'Das geht nicht.');
    switch (a.type) {
      case 'ready': return this.weiter(seat);
      case 'trumpf':
        soll(this.phase === 'trumpfwahl', 'Trumpf steht schon fest.');
        soll(seat === this.geber, 'Trumpf wählt der Geber.');
        soll(R.FARBEN.includes(a.farbe), 'Wähl eine der vier Farben.');
        this.trumpf = a.farbe;
        this.events.push({ t: 'trumpfwahl', seat, farbe: a.farbe });
        return this.ansagePhase();
      case 'ansage': return this.ansage(seat, a.zahl);
      case 'karte': return this.karte(seat, a.karte);
      default: soll(false, 'Das geht nicht.');
    }
  }

  ansage(seat, zahl) {
    soll(this.phase === 'ansage', this.phase === 'trumpfwahl' ? 'Der Geber wählt zuerst Trumpf.' : 'Angesagt ist schon.');
    soll(this.offen ? this.turn === seat : this.ansagen[seat] == null, this.offen ? 'Du bist nicht dran.' : 'Du hast schon angesagt.');
    soll(Number.isInteger(zahl) && zahl >= 0 && zahl <= this.runde, `Sag eine Zahl von 0 bis ${this.runde} an.`);
    soll(!this.offen || zahl !== R.verboten(this.ansagen, this.runde, this.rules), `${zahl} geht nicht. Sonst wären genau so viele Stiche angesagt, wie es gibt.`);
    this.ansagen[seat] = zahl;
    this.events.push({ t: 'ansage', seat, ...(this.offen ? { zahl } : {}) }); // sonst nur, dass angesagt wurde
    if (this.ansagen.some((x) => x == null)) { if (this.offen) this.turn = this.links(seat); return; }
    if (this.rules.ansage === 'verdeckt') this.events.push({ t: 'aufgedeckt', ansagen: this.ansagen.slice() });
    this.phase = 'spiel';
    this.turn = this.links(this.geber); // wer zuerst angesagt hat (oder hätte), spielt an
  }

  karte(seat, c) {
    soll(this.phase === 'spiel', 'Gerade kannst du keine Karte spielen.');
    soll(this.turn === seat, 'Du bist nicht dran.');
    const hand = this.haende[seat];
    if (this.blind) c = hand[0]; // Hellsehen: Der Spieler kennt seine einzige Karte nicht
    soll(hand.includes(c), 'Diese Karte hast du nicht.');
    const liegt = this.stich.map((x) => x.karte);
    soll(R.erlaubt(hand, liegt).includes(c), `Du musst ${R.FARBNAME[R.angespielt(liegt)]} bedienen.`);
    this.haende[seat] = hand.filter((x) => x !== c);
    this.stich.push({ seat, karte: c });
    this.gespielt.push(c);
    this.events.push({ t: 'karte', seat, karte: c });
    if (this.stich.length < this.n) { this.turn = this.links(seat); return; }
    this.gewinner = this.stich[R.gewinner(this.stich.map((x) => x.karte), this.trumpf)].seat;
    this.stiche[this.gewinner]++;
    this.phase = 'stichende'; this.turn = null;
    this.timer = { ms: ZEIT.stich };
    this.events.push({ t: 'stich', seat: this.gewinner });
  }

  /** Der Stich wird weggeräumt: nächster Stich oder Abrechnung. */
  abraeumen() {
    const seat = this.gewinner;
    this.letzter = { stich: this.stich, seat }; this.stich = []; this.gewinner = null;
    this.events.push({ t: 'abraeumen', seat });
    if (this.haende[seat].length) { this.phase = 'spiel'; this.turn = seat; return; }
    const punkte = this.ansagen.map((a, i) => R.punkte(a, this.stiche[i]));
    punkte.forEach((p, i) => { this.stand[i] += p; });
    this.verlauf.push([this.ansagen.slice(), this.stiche.slice()]);
    this.ready = [];
    if (this.runde === this.runden) {
      const max = Math.max(...this.stand);
      this.sieger = this.stand.map((_, i) => i).filter((i) => this.stand[i] === max);
      this.phase = 'gameOver';
    } else { this.phase = 'rundenende'; this.timer = { ms: ZEIT.runde }; }
    this.events.push({ t: 'wertung', runde: this.runde, ansagen: this.ansagen.slice(), stiche: this.stiche.slice(), punkte, stand: this.stand.slice(), sieger: this.sieger });
  }

  weiter(seat) {
    if (this.phase !== 'rundenende' || this.ready.includes(seat)) return;
    this.ready.push(seat);
    if (this.ready.length === this.n) this.austeilen();
  }

  tick() {
    if (!this.timer) return;
    this.timer = null;
    if (this.phase === 'stichende') this.abraeumen(); else if (this.phase === 'rundenende') this.austeilen();
  }

  /** Was ein Spieler sehen darf: keine fremden Karten, keine noch geheimen Ansagen, beim Hellsehen nicht die eigene Karte. */
  view(seat) {
    const fertig = this.phase === 'rundenende' || this.phase === 'gameOver';
    const alleSehen = this.offen || fertig || (this.rules.ansage === 'verdeckt' && this.phase !== 'ansage' && this.phase !== 'trumpfwahl');
    return {
      phase: this.phase, n: this.n, rules: this.rules, runde: this.runde, runden: this.runden, geber: this.geber, turn: this.turn,
      trumpfkarte: this.trumpfkarte, trumpf: this.trumpf, blind: this.blind,
      hand: this.blind ? this.haende[seat].map(() => '?') : this.haende[seat].slice(),
      andere: this.blind ? this.haende.map((h, i) => (i === seat ? null : h[0] || null)) : null,
      ansagen: this.ansagen.map((a, i) => (alleSehen || i === seat ? a : null)), angesagt: this.ansagen.map((a) => a != null),
      verboten: this.phase === 'ansage' && this.turn === seat ? R.verboten(this.ansagen, this.runde, this.rules) : null,
      stiche: this.stiche.slice(), stich: this.stich.slice(), letzter: this.letzter || null, gewinner: this.gewinner,
      stand: this.stand.slice(), verlauf: this.verlauf, ready: this.ready.slice(), sieger: this.sieger,
    };
  }
  /** Für Bots zusätzlich: welche Karten in dieser Runde schon offen lagen. Das kann sich auch ein Mensch merken. */
  botView(seat) { return { ...this.view(seat), seat, gespielt: this.gespielt.slice() }; }
}

module.exports = { Game, ZEIT };
