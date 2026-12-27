'use strict';
/*
 * Schwimmen (31): Ablauf einer Partie. Reines Regelwerk ohne Netzwerk.
 * Phasen: 'geber' (Geber wählt sein Päckchen), 'zug', 'aufdecken' (Ergebnis liegt offen), 'gameOver'.
 * leben[i]: 3, 2, 1, dann 0 (schwimmt) und -1 (raus).
 */
const crypto = require('crypto');
const R = require('../public/schwimmen-regeln');
const { RuleError } = require('../engine');

const ZEIT = { aufdecken: 25_000, nachklopfen: 8_000 }; // danach geht es von selbst weiter
const soll = (ok, text) => { if (!ok) throw new RuleError(text); };
function mischen(cards) {
  const a = cards.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

class Game {
  /** deck: feste Kartenreihenfolge nur für Tests. Ausgeteilt wird jedem dreimal am Stück ab links vom Geber, der Geber zuletzt mit zwei Päckchen. */
  constructor({ players, rules, dealer, deck } = {}) {
    soll(Number.isInteger(players) && players >= R.MIN && players <= R.MAX, 'Schwimmen geht mit zwei bis acht Spielern.');
    this.n = players;
    this.rules = R.pruefen(rules);
    this.leben = Array(players).fill(this.rules.leben);
    this.dealer = dealer ?? crypto.randomInt(players);
    this.events = [];
    this.timer = null;
    this.runde = 0;                   // wie oft schon ausgeteilt wurde
    this.sieger = null;
    this.austeilen(deck);
  }

  toJSON() { const { events, ...rest } = this; return rest; }
  static fromJSON(d) { return Object.assign(Object.create(Game.prototype), { schubWeg: Array(d.n).fill(false), mitgeklopft: [] }, d, { events: [], rules: R.pruefen(d.rules) }); }
  takeEvents() { const e = this.events; this.events = []; return e; }

  dabei(i) { return this.leben[i] >= 0; }
  get aktive() { return this.leben.map((_, i) => i).filter((i) => this.dabei(i)); }
  naechster(i) { do i = (i + 1) % this.n; while (!this.dabei(i)); return i; }

  austeilen(deck) {
    this.stapel = deck ? deck.slice() : mischen(R.DECK);
    this.ablage = [];
    this.haende = Array.from({ length: this.n }, () => []);
    this.bekannt = Array.from({ length: this.n }, () => []); // offen aufgenommene Karten, die jeder am Tisch gesehen hat
    this.mitte = [];
    this.zuege = 0;                   // Züge seit dem Austeilen
    this.geschoben = 0;               // direkt hintereinander geschoben
    this.schubWeg = Array(this.n).fill(false); // Schieben darf jeder nur einmal pro Austeilen
    this.geklopft = null;             // Platz dessen, der zuerst geklopft hat
    this.mitgeklopft = [];            // wer danach auch geklopft hat, braucht mindestens so viel wie der Erste
    this.offen = null;                // nach dem Klopfen: wer noch einen Zug hat
    this.nach = false;                // hat gezogen und darf noch klopfen
    this.letzte = Array(this.n).fill(null);
    this.ergebnis = null;
    this.ready = [];
    this.timer = null;
    this.runde++;
    for (let i = this.naechster(this.dealer); ; i = this.naechster(i)) { this.haende[i] = this.stapel.splice(0, 3); if (i === this.dealer) break; }
    this.zweites = this.stapel.splice(0, 3);
    this.phase = 'geber';
    this.turn = this.dealer;
    this.events.push({ t: 'austeilen', geber: this.dealer, aktive: this.aktive, leben: this.leben.slice() });
    this.pruefeSofort();
  }

  /** 31 oder Feuer: sofort aufdecken. */
  pruefeSofort() {
    if (!this.aktive.some((i) => R.sofort(this.haende[i], this.rules))) return false;
    if (this.phase === 'geber') { this.mitte = this.zweites; this.zweites = null; } // der Geber hatte noch nicht gewählt, es zählt sein erstes Päckchen
    this.aufdecken();
    return true;
  }

  get ersteRunde() { return this.zuege < this.aktive.length; }

  /** Warum darf der, der dran ist, nicht klopfen? null: Er darf. */
  klopfSperre() {
    if (this.phase !== 'zug') return 'Klopfen geht gerade nicht.';
    if (this.geklopft != null) return this.nach ? 'Es wurde schon geklopft.' : null; // mitklopfen geht nur anstelle des letzten Zuges
    if (!this.rules.ersteRunde && (this.nach ? this.zuege - 1 : this.zuege) < this.aktive.length) return 'Klopfen geht erst, wenn jeder einmal dran war.';
    return null;
  }

  act(seat, a) {
    soll(a && typeof a === 'object', 'Das geht nicht.');
    if (a.type === 'ready') return this.weiter(seat);
    soll(this.dabei(seat), 'Du bist ausgeschieden und schaust zu.');
    soll(this.phase === 'geber' || this.phase === 'zug', 'Gerade ist niemand am Zug.');
    soll(this.turn === seat, 'Du bist nicht dran.');
    if (this.phase === 'geber') {
      soll(a.type === 'behalten' || a.type === 'anderes', 'Wähl zuerst dein Päckchen.');
      const erstes = this.haende[seat];
      if (a.type === 'behalten') this.mitte = this.zweites; else { this.haende[seat] = this.zweites; this.mitte = erstes; }
      this.zweites = null;
      this.phase = 'zug';
      this.turn = this.naechster(this.dealer);
      this.events.push({ t: 'wahl', seat, behalten: a.type === 'behalten', mitte: this.mitte.slice() });
      this.pruefeSofort();
      return;
    }
    if (this.nach) {
      soll(a.type === 'klopfen' || a.type === 'fertig', 'Dein Zug ist gemacht. Du kannst nur noch klopfen.');
      this.nach = false; this.timer = null;
      if (a.type === 'klopfen') this.klopfen(seat);
      return this.zugEnde(seat);
    }
    switch (a.type) {
      case 'tauschen': {
        const h = this.haende[seat], i = h.indexOf(a.gib), k = this.mitte.indexOf(a.nimm);
        soll(typeof a.gib === 'string' && typeof a.nimm === 'string', 'Du kannst eine Karte tauschen oder alle drei, aber nicht zwei.');
        soll(i >= 0 && k >= 0, 'Diese Karte liegt nicht mehr da.');
        h[i] = a.nimm; this.mitte[k] = a.gib;
        this.bekannt[seat] = [...this.bekannt[seat].filter((c) => c !== a.gib), a.nimm];
        this.geschoben = 0;
        this.letzte[seat] = 'tauscht eine Karte';
        this.events.push({ t: 'tausch', seat, gibt: [a.gib], nimmt: [a.nimm] });
        break;
      }
      case 'alle': {
        const gibt = this.haende[seat], nimmt = this.mitte;
        this.haende[seat] = nimmt; this.mitte = gibt;
        this.bekannt[seat] = nimmt.slice();
        this.geschoben = 0;
        this.letzte[seat] = 'tauscht alle drei';
        this.events.push({ t: 'tausch', seat, gibt: gibt.slice(), nimmt: nimmt.slice() });
        break;
      }
      case 'schieben':
        soll(!this.schubWeg[seat], 'Du hast in dieser Runde schon geschoben. Tausch oder klopf.');
        this.schubWeg[seat] = true;
        this.geschoben++;
        this.letzte[seat] = 'schiebt';
        this.events.push({ t: 'schieben', seat });
        break;
      case 'klopfen': {
        const grund = this.klopfSperre();
        soll(!grund, grund);
        this.zuege++;
        this.klopfen(seat);
        return this.zugEnde(seat);
      }
      default: soll(false, 'Das geht nicht.');
    }
    this.zuege++;
    if (this.offen) this.offen = this.offen.filter((i) => i !== seat);
    if (this.pruefeSofort()) return;
    this.nach = true;
    if (this.rules.klopfen === 'danach' && !this.klopfSperre()) { this.timer = { ms: ZEIT.nachklopfen }; return; }
    this.nach = false;
    this.zugEnde(seat);
  }

  klopfen(seat) {
    const mit = this.geklopft != null;
    if (mit) { this.mitgeklopft.push(seat); this.offen = this.offen.filter((i) => i !== seat); } else { this.geklopft = seat; this.offen = this.aktive.filter((i) => i !== seat); }
    this.letzte[seat] = mit ? 'hat mitgeklopft' : 'hat geklopft';
    this.events.push({ t: 'klopfen', seat, mit, erster: this.geklopft });
  }

  zugEnde(seat) {
    if (this.offen && !this.offen.length) return this.aufdecken();
    if (!this.offen && this.geschoben >= this.aktive.length) this.neueMitte();
    this.turn = this.naechster(seat);
  }

  neueMitte() {
    let gemischt = false;
    if (this.stapel.length < 3) { this.stapel.push(...mischen(this.ablage)); this.ablage = []; gemischt = true; }
    const alt = this.mitte;
    this.mitte = this.stapel.splice(0, 3);
    this.ablage.push(...alt);
    this.geschoben = 0;
    this.events.push({ t: 'neueMitte', alt: alt.slice(), mitte: this.mitte.slice(), gemischt });
  }

  aufdecken() {
    const haende = this.aktive.map((seat) => ({ seat, karten: this.haende[seat].slice(), wert: R.werten(this.haende[seat], this.rules) }));
    const feuer = haende.filter((h) => h.wert.art === 'feuer').map((h) => h.seat);
    const einund = haende.filter((h) => h.wert.art === '31').map((h) => h.seat);
    // Wer mitgeklopft hat und weniger hat als der Erste, verliert allein. Die schlechteste Hand kommt dann davon.
    const pkt = (i) => haende.find((h) => h.seat === i).wert.punkte;
    const zuwenig = feuer.length ? [] : this.mitgeklopft.filter((i) => pkt(i) < pkt(this.geklopft));
    const verlierer = feuer.length ? this.aktive.filter((i) => !feuer.includes(i)) : zuwenig.length ? zuwenig : R.verlierer(haende, this.rules);
    // Gingen alle Verbliebenen gleichzeitig unter, zählt es nicht: neu austeilen
    const wiederholt = this.aktive.every((i) => verlierer.includes(i) && this.leben[i] === 0);
    const vorher = this.leben.slice();
    if (!wiederholt) for (const i of verlierer) this.leben[i]--;
    this.ergebnis = {
      grund: feuer.length ? 'feuer' : einund.length ? '31' : 'klopfen', geklopft: this.geklopft, mitgeklopft: this.mitgeklopft.slice(), zuwenig, feuer, einund, haende, verlierer: wiederholt ? [] : verlierer, wiederholt,
      schwimmt: verlierer.filter((i) => this.leben[i] === 0 && vorher[i] === 1), raus: verlierer.filter((i) => this.leben[i] < 0),
    };
    this.turn = null; this.offen = null; this.nach = false;
    this.ready = [];
    const rest = this.aktive;
    if (rest.length === 1) { this.phase = 'gameOver'; this.sieger = rest[0]; this.timer = null; }
    else { this.phase = 'aufdecken'; this.timer = { ms: ZEIT.aufdecken }; }
    this.events.push({ t: 'aufdecken', ...this.ergebnis, sieger: this.sieger });
  }

  /** Ergebnis gesehen. Weiter geht es, wenn alle noch Mitspielenden so weit sind, spätestens nach einer Weile von selbst. */
  weiter(seat) {
    if (this.phase !== 'aufdecken' || !this.dabei(seat) || this.ready.includes(seat)) return;
    this.ready.push(seat);
    if (this.aktive.every((i) => this.ready.includes(i))) this.neuAusteilen();
  }
  neuAusteilen() { this.dealer = this.naechster(this.dealer); this.austeilen(); }

  tick() {
    if (!this.timer) return;
    this.timer = null;
    if (this.phase === 'aufdecken') this.neuAusteilen();
    else if (this.nach) this.act(this.turn, { type: 'fertig' });
  }

  /** Was ein Spieler sehen darf. Fremde Karten nur nach dem Aufdecken. */
  view(seat) {
    const dran = this.turn === seat, ziehen = this.phase === 'zug' && dran && !this.nach;
    return {
      phase: this.phase, n: this.n, rules: this.rules, runde: this.runde, dealer: this.dealer, turn: this.turn,
      leben: this.leben.slice(), hand: this.haende[seat].slice(), mitte: this.mitte.slice(), verdeckt: this.phase === 'geber' ? 3 : 0,
      stapel: this.stapel.length, geschoben: this.geschoben, geklopft: this.geklopft, mitgeklopft: this.mitgeklopft.slice(), offen: this.offen && this.offen.slice(), letzte: this.letzte.slice(),
      ersteRunde: this.ersteRunde, nach: this.nach, ziehen, schieben: ziehen && !this.schubWeg[seat], geschobenSchon: this.schubWeg[seat], klopfen: dran && !this.klopfSperre(), sperre: this.klopfSperre(),
      ready: this.ready.slice(), sieger: this.sieger, ergebnis: this.ergebnis,
    };
  }
  /** Für Bots zusätzlich: welche Karten andere offen aus der Mitte genommen haben. Das kann sich auch ein Mensch merken. */
  botView(seat) { return { ...this.view(seat), seat, bekannt: this.bekannt.map((b, i) => (i === seat ? [] : b.slice())) }; }
}

module.exports = { Game, ZEIT };
