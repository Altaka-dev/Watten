'use strict';
/*
 * Spielt sehr viele Runden mit gleichem Einsatz nach der Tipp-Hilfe und misst den Vorteil der Bank.
 * Start: node blackjack/simulation.js 10000000     Mit den Standardregeln müssen etwa 0,2 bis 0,7 % herauskommen.
 * Es läuft genau das Programm, das auch am Tisch läuft, mit Mischen, Teilen und Abrechnen.
 */
const { Worker, isMainThread, workerData, parentPort } = require('worker_threads');
const os = require('os');
const R = require('../public/blackjack-regeln');
const { Tisch } = require('./engine');

function simuliere(runden, rules) {
  const t = new Tisch({ rules, uhr: () => 1, tempo: 0 }), E = 10, z = { runden: 0, summe: 0, quadrat: 0, einsatz: 0, blackjacks: 0, geteilt: 0, verdoppelt: 0 };
  const s = t.kommen({ id: 'a', name: 'A', schluessel: 'a' }); s.chips = s.bekommen = 1e12;
  while (z.runden < runden) {
    if (t.phase === 'setzen') t.setzen('a', E, true);
    if (t.phase === 'versicherung') t.versichern('a', false);
    while (t.phase === 'zuege') { const h = s.haende[s.handNr]; t.zug('a', R.tipp(h.karten, t.bank[0], R.zuege(h, s.haende, s.chips, t.rules)).zug); }
    const n = s.ergebnis.netto / E; z.runden++; z.summe += n; z.quadrat += n * n; z.einsatz += s.ergebnis.einsaetze.reduce((a, b) => a + b, 0) / E;
    if (s.haende[0].blackjack) z.blackjacks++; if (s.haende.length > 1) z.geteilt++; if (s.haende.some((h) => h.verdoppelt)) z.verdoppelt++;
    t.events = []; t.neueRunde(); t.events = [];
  }
  return z;
}
const auswerten = (l) => {
  const z = l.reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]]))), m = z.summe / z.runden, p = (x) => (100 * x) / z.runden;
  return { runden: z.runden, vorteil: -100 * m, fehler: 100 * Math.sqrt((z.quadrat / z.runden - m * m) / z.runden), blackjacks: p(z.blackjacks), geteilt: p(z.geteilt), verdoppelt: p(z.verdoppelt), einsatz: z.einsatz / z.runden };
};
module.exports = { simuliere, auswerten };

if (!isMainThread && workerData && workerData.simulation) parentPort.postMessage(simuliere(workerData.runden, workerData.rules));
else if (require.main === module) {
  const n = Number(process.argv[2]) || 10_000_000, rules = JSON.parse(process.argv[3] || '{}'), k = Math.max(1, os.availableParallelism());
  Promise.all(Array.from({ length: k }, () => new Promise((ok, nein) => { const w = new Worker(__filename, { workerData: { simulation: true, runden: Math.ceil(n / k), rules } }); w.once('message', ok); w.once('error', nein); }))).then((l) => {
    const e = auswerten(l), f = (x) => x.toFixed(3).replace('.', ',');
    console.log(`${e.runden.toLocaleString('de')} Runden ${JSON.stringify(rules)}: Vorteil der Bank ${f(e.vorteil)} % (Messfehler ±${f(2 * e.fehler)}), Blackjack ${f(e.blackjacks)} %, geteilt ${f(e.geteilt)} %, verdoppelt ${f(e.verdoppelt)} %`);
  });
}
