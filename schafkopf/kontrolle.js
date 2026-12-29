'use strict';
/*
 * Zweite, unabhängige Prüfung der Schafkopf-Regeln, nur für die Tests. Benutzt absichtlich nichts aus schafkopf-regeln.js:
 * Hier stehen ausgeschriebene Listen statt berechneter Reihenfolgen, und die Abrechnung geht über Zahlungen von Spieler zu Spieler.
 */
const HERREN = 'EO GO HO SO EU GU HU SU'.split(' ');
const TRUMPF = {
  sauspiel: [...HERREN, 'HA', 'HX', 'HK', 'H9', 'H8', 'H7'], ramsch: [...HERREN, 'HA', 'HX', 'HK', 'H9', 'H8', 'H7'],
  wenz: ['EU', 'GU', 'HU', 'SU'], geier: ['EO', 'GO', 'HO', 'SO'], E: [...HERREN, 'EA', 'EX', 'EK', 'E9', 'E8', 'E7'], G: [...HERREN, 'GA', 'GX', 'GK', 'G9', 'G8', 'G7'],
  H: [...HERREN, 'HA', 'HX', 'HK', 'H9', 'H8', 'H7'], S: [...HERREN, 'SA', 'SX', 'SK', 'S9', 'S8', 'S7'],
};
const FARBWENZ = ['A', 'X', 'K', 'O', '9', '8', '7'], FARBGEIER = ['A', 'X', 'K', 'U', '9', '8', '7'];
const liste = (sp) => (sp.art === 'farbwenz' ? ['EU', 'GU', 'HU', 'SU', ...FARBWENZ.map((w) => sp.farbe + w)] : sp.art === 'farbgeier' ? ['EO', 'GO', 'HO', 'SO', ...FARBGEIER.map((w) => sp.farbe + w)] : sp.art === 'geier' ? TRUMPF.geier : sp.art.startsWith('wenz') ? TRUMPF.wenz : sp.art.startsWith('solo') ? TRUMPF[sp.farbe] : TRUMPF.sauspiel);
const farbe = (sp) => (sp.art.endsWith('geier') ? FARBGEIER : sp.art === 'farbwenz' ? FARBWENZ : sp.art.startsWith('wenz') ? ['A', 'X', 'K', 'O', '9', '8', '7'] : ['A', 'X', 'K', '9', '8', '7']);

function gewinner(stich, sp) {
  for (const t of liste(sp)) { const i = stich.indexOf(t); if (i >= 0) return i; }     // höchsten Trumpf suchen
  for (const w of farbe(sp)) { const i = stich.indexOf(stich[0][0] + w); if (i >= 0) return i; } // sonst höchste der ersten Farbe
  throw new Error('kein Gewinner');
}

function erlaubt(hand, stich, sp, gesucht) {
  const T = liste(sp), tr = hand.filter((c) => T.includes(c)), von = (f) => hand.filter((c) => c[0] === f && !T.includes(c));
  const ruf = sp.sau ? sp.sau[0] : null, gebunden = !!ruf && !gesucht && hand.includes(sp.sau);
  if (stich.length === 0) {
    if (!gebunden || von(ruf).length >= 4) return hand.slice();
    return hand.filter((c) => T.includes(c) || c[0] !== ruf || c === sp.sau);
  }
  const erste = stich[0], muss = T.includes(erste) ? tr : von(erste[0]);
  if (muss.length) return gebunden && !T.includes(erste) && erste[0] === ruf ? [sp.sau] : muss;
  return gebunden && hand.length > 1 ? hand.filter((c) => c !== sp.sau) : hand.slice();
}

const WERT = { A: 11, X: 10, K: 4, O: 3, U: 2 };
const zaehle = (karten) => { let s = 0; for (const c of karten) s += WERT[c[1]] || 0; return s; };

/** stiche: [{ seat, karten[4] }], haende: Blätter nach dem Austeilen. Liefert die Punkte der vier Plätze. */
function abrechnung({ sp, spieler, haende, stiche, kontra, retour }, rules) {
  const konto = [0, 0, 0, 0], zahlt = (von, an, b) => { konto[von] -= b; konto[an] += b; };
  const meine = (i) => stiche.filter((s) => s.seat === i), augen = [0, 1, 2, 3].map((i) => zaehle(meine(i).flatMap((s) => s.karten)));
  if (sp.art === 'ramsch') {
    const durch = [0, 1, 2, 3].find((i) => meine(i).length === 8);
    if (durch !== undefined) { for (let i = 0; i < 4; i++) if (i !== durch) zahlt(i, durch, 7); return konto; }
    const T = TRUMPF.ramsch, tr = [0, 1, 2, 3].map((i) => meine(i).flatMap((s) => s.karten).filter((c) => T.includes(c)));
    const schlimmer = (a, b) => augen[a] - augen[b] || meine(a).length - meine(b).length || tr[a].length - tr[b].length || (tr[a].length ? Math.min(...tr[b].map((c) => T.indexOf(c))) - Math.min(...tr[a].map((c) => T.indexOf(c))) : 0);
    const reihe = [0, 1, 2, 3].sort((a, b) => schlimmer(b, a));
    if (schlimmer(reihe[0], reihe[1]) === 0) return konto;
    let b = 1; for (let i = 0; i < 4; i++) if (!meine(i).length) b += b;
    for (const i of reihe.slice(1)) zahlt(reihe[0], i, b);
    return konto;
  }
  const team = [0, 1, 2, 3].filter((i) => i === spieler || (sp.sau && haende[i].includes(sp.sau))), andere = [0, 1, 2, 3].filter((i) => !team.includes(i));
  const sTeam = team.reduce((x, i) => x + meine(i).length, 0), aTeam = team.reduce((x, i) => x + augen[i], 0), tout = sp.art.endsWith('tout');
  const siegt = tout ? sTeam === 8 : aTeam > 60;
  let b = sp.art === 'sauspiel' ? 1 : 5;
  if (!tout) {
    const stVerlierer = siegt ? 8 - sTeam : sTeam, augVerlierer = siegt ? 120 - aTeam : aTeam;
    if (stVerlierer === 0) b += 2; else if (siegt ? augVerlierer <= 29 : augVerlierer <= 30) b += 1;
  }
  if (rules.laufende) {
    const T = liste(sp), hatTop = team.some((i) => haende[i].includes(T[0])), seite = hatTop ? team : andere;
    let n = 0; while (n < T.length && seite.some((i) => haende[i].includes(T[n]))) n++;
    const [ab, bis] = sp.art === 'sauspiel' ? [3, 14] : sp.art.startsWith('wenz') || sp.art === 'geier' ? [2, 4] : sp.art.startsWith('farb') ? [2, 8] : [3, 8];
    if (n >= ab) b += n > bis ? bis : n;
  }
  if (tout) b += b; if (kontra) b += b; if (retour) b += b;
  if (sp.art === 'sauspiel') { const [v, g] = siegt ? [andere, team] : [team, andere]; zahlt(v[0], g[0], b); zahlt(v[1], g[1], b); } else for (const i of andere) if (siegt) zahlt(i, spieler, b); else zahlt(spieler, i, b);
  return konto;
}

module.exports = { gewinner, erlaubt, abrechnung, zaehle };
