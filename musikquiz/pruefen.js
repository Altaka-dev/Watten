'use strict';
/* Prüft, ob Deezer zu jedem Lied der Liste einen passenden Ausschnitt hat. Aufruf: node musikquiz/pruefen.js */
const { LIEDER } = require('./lieder');
const Deezer = require('./deezer');

async function pruefen(log = console.log) {
  let gut = 0; const schlecht = [];
  for (const l of LIEDER) {
    try { const t = await Deezer.finde(l); if (t) gut++; else schlecht.push(l.id); } catch (e) { schlecht.push(`${l.id} (${e.message})`); }
    await new Promise((r) => setTimeout(r, 250)); // Deezer erlaubt 50 Anfragen in 5 Sekunden
  }
  log(`Musikquiz-Prüfung: ${gut} von ${LIEDER.length} Liedern gefunden.`);
  for (let i = 0; i < schlecht.length; i += 8) log(`Musikquiz ohne Ausschnitt: ${schlecht.slice(i, i + 8).join(' ; ')}`);
  return { gut, schlecht };
}
module.exports = pruefen;
if (require.main === module) pruefen();
