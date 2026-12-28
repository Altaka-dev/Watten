'use strict';
/* Bots für Blackjack. Sie sehen nur, was alle sehen, und kennen den Stapel nicht. Meist spielen sie nach der Tipp-Hilfe. */
const R = require('../public/blackjack-regeln');

/* mut: welcher Teil der Chips ungefähr gesetzt wird. fehler: wie oft ein Zug danebengeht. versichert: wie oft sie sich beim Ass absichern. */
const CHARAKTERE = {
  vorsichtig: { mut: 0.03, fehler: 0.12, versichert: 0.5 },
  ruhig: { mut: 0.06, fehler: 0.04, versichert: 0 },
  locker: { mut: 0.1, fehler: 0.2, versichert: 0.2 },
  mutig: { mut: 0.22, fehler: 0.1, versichert: 0.05 },
};
const ARTEN = Object.keys(CHARAKTERE);

function einsatz(s, c, zufall) {
  const n = Math.round((s.chips * c.mut * (0.5 + zufall())) / R.SCHRITT) * R.SCHRITT;
  return Math.max(R.MIN, Math.min(R.maxEinsatz(s.chips), n));
}
/** Typische kleine Fehler: zu früh halten, nicht verdoppeln, nicht teilen, einmal zu oft ziehen. */
function patzer(karten, bank, kann, zug) {
  const { summe, weich } = R.wert(karten);
  if (zug === 'verdoppeln') return 'ziehen';
  if (zug === 'teilen') return R.tipp(karten, bank, kann.filter((z) => z !== 'teilen')).zug;
  if (!weich && summe >= 12 && summe <= 16) return zug === 'ziehen' ? 'halten' : 'ziehen';
  return zug;
}
/** v: Sicht des Tisches, id: der Bot. Liefert einen Zug oder null, wenn gerade nichts zu tun ist. */
function decide(v, id, art, zufall = Math.random) {
  const s = v.plaetze.find((x) => x && x.id === id), c = CHARAKTERE[art] || CHARAKTERE.ruhig;
  if (!s) return null;
  if (v.phase === 'setzen') return !s.fertig && s.chips >= R.MIN && v.plaetze.some((x) => x && !x.bot && x.fertig) ? { type: 'setzen', betrag: einsatz(s, c, zufall), fertig: true } : null;
  if (v.phase === 'versicherung') return s.dabei && !s.vEntschieden ? { type: 'versichern', ja: zufall() < c.versichert && s.chips >= s.haende[0].einsatz / 2 } : null;
  if (v.phase !== 'zuege' || s.handNr == null) return null;
  const h = s.haende[s.handNr], kann = R.zuege(h, s.haende, s.chips, v.rules), zug = R.tipp(h.karten, v.bank[0], kann).zug;
  return { type: 'zug', zug: zufall() < c.fehler ? patzer(h.karten, v.bank[0], kann, zug) : zug };
}
module.exports = { decide, ARTEN, CHARAKTERE };
