'use strict';
/*
 * Prüft, ob Deezer zu jedem Lied der Liste einen passenden Ausschnitt hat und ob das Jahr stimmen kann.
 * Aufruf: node musikquiz/pruefen.js
 */
const { LIEDER } = require('./lieder');
const Deezer = require('./deezer');
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

async function nochmal(f) { // Deezer erlaubt 50 Anfragen in 5 Sekunden, auch zusammen mit anderen auf demselben Server
  for (let i = 0; ; i++) { try { return await f(); } catch (e) { if (i >= 6) throw e; await warte(3000); } }
}
async function pruefen(log = console.log) {
  let gut = 0; const fehlt = [], anders = [], jahre = [];
  const zeig = (titel, l, n) => { for (let i = 0; i < l.length; i += n) log(`Musikquiz ${titel}: ${l.slice(i, i + n).join(' ; ')}`); };
  for (const [i, l] of LIEDER.entries()) {
    try {
      const t = await nochmal(() => Deezer.finde(l));
      if (!t) fehlt.push(l.id);
      else {
        gut++;
        if (Deezer.glatt(t.treffer) !== Deezer.glatt(`${l.titel} / ${l.interpret}`) && !/remaster|feat|with|radio edit|single version|original version/i.test(t.treffer)) anders.push(t.treffer);
        await warte(120);
        // Früher erschienen als gedacht? Und ab 1995 verrät die Kennung der Aufnahme (ISRC) ungefähr das Jahr.
        const d = await nochmal(() => Deezer.genau(t.nummer)), aus = Number(String(d.release_date).slice(0, 4)), zwei = Number(String(d.isrc).slice(5, 7)), isrc = zwei > 30 ? 1900 + zwei : 2000 + zwei;
        if ((aus > 1900 && aus < l.jahr) || (l.jahr >= 1995 && isrc < l.jahr - 1) || (l.jahr >= 2000 && Math.min(aus || 9999, isrc) > l.jahr + 1)) jahre.push(`${l.jahr}? ${l.id} (${aus}, ISRC ${isrc})`);
      }
    } catch (e) { fehlt.push(`${l.id} (${e.message})`); }
    await warte(120);
    if (i % 500 === 499) log(`Musikquiz-Prüfung: ${i + 1} von ${LIEDER.length} durch`);
  }
  zeig('ohne Ausschnitt', fehlt, 15); zeig('andere Fassung', anders, 15); zeig('Jahr prüfen', jahre, 10);
  log(`Musikquiz-Prüfung fertig: ${gut} von ${LIEDER.length} Liedern gefunden.`);
  return { gut, fehlt, anders, jahre };
}
module.exports = pruefen;
if (require.main === module) pruefen();
