'use strict';
/*
 * Kartenbilder nach den Entwürfen von Robin. Dateien: img/<Ordner><Farbe><Wert>.webp, img/back.webp
 * Jeder wählt sein Blatt selbst, die andern merken davon nichts.
 */
const Cards = (() => {
  const V = '?v=5'; // hochzählen, wenn Kartenbilder ausgetauscht werden, sonst zeigen Browser bis zu einen Tag die alten
  // Blätter zur Auswahl. farben: welche Farben fertig sind. Der Rest zeigt das klassische Blatt, auch der Weli bei weli: false.
  // namen: So heißt eine Kritische in diesem Blatt, wenn sie gelegt wird. Überall sonst bleibt es bei Max, Bell und Spitz.
  const DECKS = {
    klassisch: { name: 'Klassisch', ordner: '', farben: 'EGHS', weli: true, schau: ['GO', 'HK', 'EA'] },
    runde: { name: 'Freunde-Deck', ordner: 'runde/', farben: 'EGHS', weli: false, schau: ['SO', 'HK', 'HU'], namen: { HK: 'Der Tiger', S7: 'Flo', E7: 'Mika' } },
  };
  let deck = 'klassisch';
  try { const d = JSON.parse(localStorage.getItem('watten-blatt')); if (Object.hasOwn(DECKS, d)) deck = d; } catch { /* dann eben das klassische */ }
  const hat = (d, c) => (c === 'S6' ? DECKS[d].weli : DECKS[d].farben.includes(c[0]));
  // Schwimmen kennt keine Kritischen: Dort zeigt das klassische Blatt diese drei Karten ohne die Namen Max, Bell und Spitz
  const OHNE_NAMEN = document.body.classList.contains('schwimmen') ? ['HK', 'S7', 'E7'] : [];
  const url = (c, d = deck) => d === 'klassisch' && OHNE_NAMEN.includes(c) ? `img/schwimmen/${c}.webp${V}` : `img/${hat(d, c) ? DECKS[d].ordner : ''}${c}.webp${V}`;
  const SUIT = { E: 'Eichel', G: 'Laub', H: 'Herz', S: 'Schell' };
  const RANK = { 6: 'Weli', 7: 'Siebener', 8: 'Achter', 9: 'Neuner', X: 'Zehner', U: 'Unter', O: 'Ober', K: 'König', A: 'Sau' };
  const name = (c) => (c === 'S6' ? 'Weli' : `${SUIT[c[0]]}-${RANK[c[1]]}`);
  const svg = (c) => `<img class="kb" data-c="${c}" src="${url(c)}" alt="${name(c)}" draggable="false">`;
  const back = `<img class="kb" src="img/back.webp${V}" alt="" draggable="false">`;
  const icon = (s) => `<img class="suit" src="img/s-${s}.webp${V}" alt="" draggable="false">`;
  // Vorab laden, damit beim Austeilen nichts nachlädt
  const keep = [];
  const laden = (src) => { const i = new Image(); i.src = src; keep.push(i); };
  const alle = Object.keys(SUIT).flatMap((s) => Object.keys(RANK).filter((r) => r !== '6' || s === 'S').map((r) => s + r));
  for (const f of ['back', 'board', ...Object.keys(SUIT).map((s) => `s-${s}`)]) laden(`img/${f}.webp${f === 'board' ? '' : V}`);
  const blattLaden = () => { document.documentElement.dataset.blatt = deck; for (const c of alle) laden(url(c)); };
  blattLaden();
  /** Blatt wechseln: tauscht alle sichtbaren Karten sofort, auch mitten in der Runde. */
  function waehle(d) {
    if (!Object.hasOwn(DECKS, d) || d === deck) return;
    deck = d;
    try { localStorage.setItem('watten-blatt', JSON.stringify(d)); } catch { /* gilt dann nur bis zum Neuladen */ }
    blattLaden();
    for (const i of document.querySelectorAll('img.kb[data-c]')) i.src = url(i.dataset.c);
  }
  return { DECKS, get deck() { return deck; }, waehle, url, spitzname: (c) => (DECKS[deck].namen || {})[c] || null, SUIT, RANK, svg, back, icon, name, keep };
})();
