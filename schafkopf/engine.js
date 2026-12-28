'use strict';
/*
 * Schafkopf, Spielablauf ohne Netzwerk. Die Regeln selbst stehen in public/schafkopf-regeln.js.
 * Phasen: 'ansage' (reihum, auch das Dagegenhalten), 'wahl' (das Spiel wird genannt), 'spiel', 'pause' (kurz Zeit für Kontra und
 * Retour nach der ersten Karte), 'stichende', 'zusammen' (alle „Weiter“, neu geben), 'spielende' (Abrechnung), 'gameOver'.
 */
const crypto = require('crypto');
const R = require('../public/schafkopf-regeln');

const { RuleError } = require('../engine'); // gleiche Fehlerart wie bei den andern Spielen, damit der Server die Begründung weitergibt
const soll = (ok, text) => { if (!ok) throw new RuleError(text); };
const ZEIT = { stich: 1700, zusammen: 2600, kontra: 3500, retour: 6000, ende: 90_000 };
const N = 4;

function mischen(cards) {
  const a = cards.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

class Game {
  /** haende: feste Karten je Platz, nur für Tests. */
  constructor({ rules, geber, haende } = {}) {
    this.n = N;
    this.rules = R.pruefen(rules);
    this.spieleGesamt = this.rules.spiele; // 0: endlos
    this.nr = 1;
    this.stand = Array(N).fill(0);
    this.verlauf = [];                      // je Spiel: { name, spieler, punkte }
    this.geber = geber ?? crypto.randomInt(N);
    this.sieger = null;
    this.events = [];
    this.austeilen(haende);
  }

  toJSON() { const { events, ...rest } = this; return rest; }
  static fromJSON(d) { return Object.assign(Object.create(Game.prototype), d, { events: [], rules: R.pruefen(d.rules) }); }
  takeEvents() { const e = this.events; this.events = []; return e; }
  links(i) { return (i + 1) % N; }
  dabei() { return true; }            // hier scheidet niemand aus

  austeilen(haende) {
    this.haende = Array.from({ length: N }, () => []);
    if (haende) this.haende = haende.map((h) => h.slice());
    else {
      const k = mischen(R.DECK);
      for (let runde = 0; runde < 2; runde++) for (let i = 1; i <= N; i++) this.haende[(this.geber + i) % N].push(...k.splice(0, 4));
    }
    this.start = this.haende.map((h) => h.slice()); // für Laufende und zum Zeigen am Ende
    Object.assign(this, {
      phase: 'ansage', turn: this.links(this.geber), timer: null,
      gesagt: Array(N).fill(null),       // was jeder zuletzt gesagt hat
      fuehrt: null, mindest: 0,          // wer gerade spielen würde und welche Spielart er mindestens genannt hat
      duell: null,                       // { wer, rang }: einer will mit etwas Höherem übernehmen
      spiel: null, spieler: null, partner: null, partnerBekannt: false,
      gesucht: false,                    // wurde die Farbe der gerufenen Sau schon angespielt?
      davon: false,
      stich: [], alte: [], letzter: null, stichNr: 1, gewinner: null, stiche: Array(N).fill(0), stichkarten: Array.from({ length: N }, () => []),
      kontra: null, retour: false, ergebnis: null, ready: [],
    });
    this.events.push({ t: 'austeilen', geber: this.geber, nr: this.nr });
    const sie = this.haende.findIndex(R.istSie);
    if (sie >= 0) { // wird sofort aufgedeckt und ist gewonnen
      this.spiel = { art: 'sie' }; this.spieler = sie;
      this.events.push({ t: 'sie', seat: sie, karten: this.haende[sie].slice() });
      this.abrechnen();
    }
  }

  act(seat, a) {
    soll(a && typeof a === 'object', 'Das geht nicht.');
    switch (a.type) {
      case 'weiter': case 'spiele': case 'hoeher': case 'halten': case 'abgeben': return this.ansage(seat, a);
      case 'spiel': return this.nennen(seat, a);
      case 'karte': return this.karte(seat, a.karte);
      case 'kontra': return this.kontraGeben(seat);
      case 'retour': return this.retourGeben(seat);
      case 'passt': soll(this.phase === 'pause' && this.darfRetour(seat), 'Das geht gerade nicht.'); return this.pauseAus(); // kein Retour, gleich weiter
      case 'ready': return this.weiterMit(seat);
      default: soll(false, 'Das geht nicht.');
    }
  }

  /* ---------- Ansagen ---------- */

  /** Was darf dieser Platz gerade sagen? hoeher: Spielarten, die er nennen könnte. */
  optionen(seat) {
    if (this.phase !== 'ansage' || this.turn !== seat) return null;
    const raenge = R.moeglich(this.haende[seat], this.rules).map((a) => R.ARTEN[a].rang), max = Math.max(...raenge);
    if (this.duell && seat === this.fuehrt) return { halten: max >= this.duell.rang, abgeben: true };
    if (this.fuehrt == null) return { weiter: true, spiele: true };
    return { weiter: true, hoeher: raenge.filter((r) => r > this.mindest).map(R.artMitRang) };
  }

  ansage(seat, a) {
    soll(this.phase === 'ansage', 'Angesagt ist schon.');
    soll(this.turn === seat, 'Du bist noch nicht dran.');
    const o = this.optionen(seat);
    soll(o[a.type], 'Das geht mit deinem Blatt gerade nicht.');
    let rang = 0;
    if (a.type === 'hoeher') { soll(o.hoeher.includes(a.art), 'Du brauchst eine höhere Spielart, die dein Blatt hergibt.'); rang = R.ARTEN[a.art].rang; }
    this.gesagt[seat] = { was: a.type, ...(rang ? { art: a.art } : a.type === 'halten' ? { art: R.artMitRang(this.duell.rang) } : {}) };
    this.events.push({ t: 'ansage', seat, ...this.gesagt[seat] });
    if (a.type === 'spiele') { this.fuehrt = seat; this.mindest = 1; return this.naechsteAnsage(seat); }
    if (a.type === 'hoeher') { this.duell = { wer: seat, rang }; this.turn = this.fuehrt; return; }
    if (a.type === 'halten') { this.mindest = this.duell.rang; this.turn = this.duell.wer; this.duell = null; return; } // der andere darf noch höher gehen
    if (a.type === 'abgeben') { this.fuehrt = this.duell.wer; this.mindest = this.duell.rang; this.duell = null; return this.naechsteAnsage(this.fuehrt); }
    this.naechsteAnsage(seat); // weiter
  }

  naechsteAnsage(seat) {
    if (seat !== this.geber) { this.turn = this.links(seat); return; }
    if (this.fuehrt != null) { this.phase = 'wahl'; this.turn = this.fuehrt; return; }
    if (this.rules.weiter === 'ramsch') { this.spiel = { art: 'ramsch' }; this.events.push({ t: 'spiel', seat: null, spiel: this.spiel }); return this.anspielen(); }
    this.phase = 'zusammen'; this.turn = null; this.timer = { ms: ZEIT.zusammen };
    this.events.push({ t: 'zusammen' });
  }

  /** Wer übrig bleibt, nennt das Spiel. Es muss mindestens so hoch sein wie das, womit er gehalten oder übernommen hat. */
  nennen(seat, a) {
    soll(this.phase === 'wahl' && this.turn === seat, 'Du sagst gerade kein Spiel an.');
    const sp = R.spielPruefen(a, this.haende[seat], this.rules);
    soll(sp, 'Dieses Spiel geht mit deinem Blatt nicht.');
    soll(R.ARTEN[sp.art].rang >= this.mindest, `Du musst mindestens ${R.ARTEN[R.artMitRang(this.mindest)].name} spielen, das hast du angesagt.`);
    this.spiel = sp; this.spieler = seat;
    if (sp.sau) this.partner = this.haende.findIndex((h) => h.includes(sp.sau));
    this.events.push({ t: 'spiel', seat, spiel: sp });
    this.anspielen();
  }
  anspielen() { this.phase = 'spiel'; this.turn = this.links(this.geber); }

  /* ---------- Kontra und Retour ---------- */

  /** Solange höchstens die erste Karte des ersten Stichs liegt. */
  frueh() { return this.stichNr === 1 && this.stich.length <= 1 && ['spiel', 'pause'].includes(this.phase); }
  darfKontra(seat) { return this.rules.kontra && this.frueh() && this.spiel.art !== 'ramsch' && this.kontra == null && seat !== this.spieler && seat !== this.partner; }
  darfRetour(seat) { return this.rules.kontra && this.frueh() && this.kontra != null && !this.retour && seat === this.spieler; }
  kontraGeben(seat) {
    soll(this.rules.kontra, 'Kontra ist ausgeschaltet.');
    soll(this.frueh() && this.spiel.art !== 'ramsch', 'Für Kontra ist es zu spät.');
    soll(this.kontra == null, 'Kontra ist schon gegeben.');
    soll(this.darfKontra(seat), 'Kontra geben nur die Gegner.');
    this.kontra = seat; this.events.push({ t: 'kontra', seat });
    if (this.phase === 'pause') this.timer = { ms: ZEIT.retour };
  }
  retourGeben(seat) {
    soll(this.darfRetour(seat), this.kontra == null ? 'Retour geht nur nach einem Kontra.' : 'Retour gibt nur der Spieler, vor der zweiten Karte.');
    this.retour = true; this.events.push({ t: 'retour', seat });
    if (this.phase === 'pause') this.pauseAus();
  }
  pauseAus() { this.phase = 'spiel'; this.timer = null; this.turn = this.links(this.stich[0].seat); }

  /* ---------- Stiche ---------- */

  karte(seat, c) {
    soll(this.phase === 'spiel', this.phase === 'pause' ? 'Kurz warten, es kann noch Kontra kommen.' : 'Gerade kannst du keine Karte spielen.');
    soll(this.turn === seat, 'Du bist nicht dran.');
    const hand = this.haende[seat], liegt = this.stich.map((x) => x.karte), sp = this.spiel;
    soll(hand.includes(c), 'Diese Karte hast du nicht.');
    const nein = R.verbot(c, hand, liegt, sp, this.gesucht);
    soll(!nein, nein);
    if (!liegt.length && sp.sau && !this.gesucht && seat === this.partner && c !== sp.sau && R.gruppe(c, sp) === sp.sau[0]) this.davon = true;
    this.haende[seat] = hand.filter((x) => x !== c);
    this.stich.push({ seat, karte: c });
    this.events.push({ t: 'karte', seat, karte: c });
    if (c === sp.sau) { this.partnerBekannt = true; this.events.push({ t: 'sau', seat }); }
    if (this.stich.length === N) {
      this.gewinner = this.stich[R.gewinner(this.stich.map((x) => x.karte), sp)].seat;
      this.stiche[this.gewinner]++;
      this.stichkarten[this.gewinner].push(...this.stich.map((x) => x.karte));
      if (sp.sau && R.gruppe(this.stich[0].karte, sp) === sp.sau[0]) this.gesucht = true;
      this.phase = 'stichende'; this.turn = null; this.timer = { ms: ZEIT.stich };
      this.events.push({ t: 'stich', seat: this.gewinner });
      return;
    }
    if (this.stichNr === 1 && this.stich.length === 1 && this.rules.kontra && sp.art !== 'ramsch' && !this.retour) {
      this.phase = 'pause'; this.turn = null; this.timer = { ms: this.kontra == null ? ZEIT.kontra : ZEIT.retour };
      return;
    }
    this.turn = this.links(seat);
  }

  abraeumen() {
    const seat = this.gewinner;
    this.letzter = { stich: this.stich, seat };
    this.alte.push(this.stich);
    this.stich = []; this.gewinner = null;
    this.events.push({ t: 'abraeumen', seat });
    if (!this.haende[seat].length) return this.abrechnen();
    this.stichNr++; this.phase = 'spiel'; this.turn = seat;
  }

  /* ---------- Abrechnung ---------- */

  abrechnen() {
    const augen = this.stichkarten.map(R.augen), sp = this.spiel;
    const e = sp.art === 'ramsch' ? R.ramschAbrechnen({ augen, stiche: this.stiche, stichkarten: this.stichkarten })
      : R.abrechnen({ sp, spieler: this.spieler, partner: this.partner, augen, stiche: this.stiche, haende: this.start, kontra: this.kontra == null ? 1 : this.retour ? 4 : 2 }, this.rules);
    this.ergebnis = { ...e, augen, stiche: this.stiche.slice() };
    e.punkte.forEach((p, i) => { this.stand[i] += p; });
    if (this.partner != null) this.partnerBekannt = true;
    this.verlauf.push({ name: R.spielName(sp), spieler: this.spieler, punkte: e.punkte });
    this.turn = null; this.ready = [];
    if (this.spieleGesamt && this.nr >= this.spieleGesamt) this.schluss();
    else { this.phase = 'spielende'; this.timer = { ms: ZEIT.ende }; }
    this.events.push({ t: 'ergebnis', art: sp.art, spieler: this.spieler, partner: this.partner, punkte: e.punkte, gewonnen: e.gewonnen, schneider: !!(e.schneider || e.schwarz), seiteS: e.seiteS, verlierer: e.verlierer, durchmarsch: e.durchmarsch, sieger: this.sieger });
  }
  /** Partie zu Ende: regulär nach dem letzten Spiel oder vom Gastgeber beim Spielen ohne Ende. */
  schluss() {
    const max = Math.max(...this.stand);
    this.sieger = this.stand.map((_, i) => i).filter((i) => this.stand[i] === max);
    this.phase = 'gameOver'; this.timer = null;
  }

  weiterMit(seat) {
    if (this.phase !== 'spielende' || this.ready.includes(seat)) return;
    this.ready.push(seat);
    if (this.ready.length === N) this.naechstes();
  }
  naechstes() { this.nr++; this.geber = this.links(this.geber); this.austeilen(); }

  tick() {
    if (!this.timer) return;
    this.timer = null;
    if (this.phase === 'stichende') this.abraeumen();
    else if (this.phase === 'pause') this.pauseAus();
    else if (this.phase === 'zusammen') { this.geber = this.links(this.geber); this.austeilen(); }
    else if (this.phase === 'spielende') this.naechstes();
  }

  /* ---------- Sichten ---------- */

  /** Was ein Spieler sehen darf: keine fremden Karten, keine Augen vor dem Ende und nie vorzeitig, wer die gerufene Sau hat. */
  view(seat) {
    const fertig = this.phase === 'spielende' || this.phase === 'gameOver', hand = this.haende[seat];
    return {
      phase: this.phase, n: N, rules: this.rules, nr: this.nr, spieleGesamt: this.spieleGesamt, geber: this.geber, turn: this.turn,
      hand: hand.slice(), anzahl: this.haende.map((h) => h.length),
      gesagt: this.gesagt, fuehrt: this.fuehrt, duell: this.duell, mindest: this.mindest,
      optionen: this.optionen(seat),
      wahl: this.phase === 'wahl' && this.turn === seat ? R.moeglich(hand, this.rules).filter((a) => R.ARTEN[a].rang >= this.mindest) : null,
      spiel: this.spiel, spieler: this.spieler,
      partner: this.partnerBekannt ? this.partner : null, ichPartner: this.partner === seat,
      gesucht: this.gesucht, kontra: this.kontra, retour: this.retour, darfKontra: !!this.spiel && this.darfKontra(seat), darfRetour: !!this.spiel && this.darfRetour(seat),
      stich: this.stich.slice(), stichNr: this.stichNr, letzter: this.letzter, gewinner: this.gewinner, stiche: this.stiche.slice(),
      stand: this.stand.slice(), verlauf: this.verlauf, ready: this.ready.slice(), sieger: this.sieger,
      ergebnis: this.ergebnis && fertig ? { ...this.ergebnis, haende: this.start } : null,
    };
  }
  /** Für Bots zusätzlich, was sich ein Mensch merken könnte: alle Karten, die schon offen lagen, und wer sie gelegt hat. */
  botView(seat) { return { ...this.view(seat), seat, alte: this.alte }; }
}

module.exports = { Game, RuleError, ZEIT, mischen };
