'use strict';
/* Kartenbilder nach dem Entwurf von Robin. Dateien: img/<Farbe><Wert>.webp, img/back.webp */
const Cards = (() => {
  const V = '?v=2'; // hochzählen, wenn Kartenbilder ausgetauscht werden, sonst zeigen Browser bis zu einen Tag die alten
  const SUIT = { E: 'Eichel', G: 'Laub', H: 'Herz', S: 'Schell' };
  const RANK = { 7: 'Siebener', 8: 'Achter', 9: 'Neuner', X: 'Zehner', U: 'Unter', O: 'Ober', K: 'König', A: 'Sau' };
  const name = (c) => `${SUIT[c[0]]}-${RANK[c[1]]}`;
  const svg = (c) => `<img class="kb" src="img/${c}.webp${V}" alt="${name(c)}" draggable="false">`;
  const back = '<img class="kb" src="img/back.webp?v=2" alt="" draggable="false">';
  const icon = (s) => `<img class="suit" src="img/s-${s}.webp${V}" alt="" draggable="false">`;
  // Vorab laden, damit beim Austeilen nichts nachlädt
  const keep = [];
  for (const f of ['back', 'board', ...Object.keys(SUIT).flatMap((s) => [`s-${s}`, ...Object.keys(RANK).map((r) => s + r)])]) {
    const i = new Image(); i.src = `img/${f}.webp${f === 'board' ? '' : V}`; keep.push(i);
  }
  return { SUIT, RANK, svg, back, icon, name, keep };
})();
