'use strict';
/* Französische Karten für Blackjack, im Code gezeichnet. Liegt in img/blackjack/ ein eigenes Bild, wird stattdessen das gezeigt. */
const BJKarten = (() => {
  const R = BJREGELN, ROT = '#b81420', SCHWARZ = '#1b1b22', GOLD = '#b98d3e';
  const FORM = {
    H: '<path d="M50 90C20 64 7 47 7 30 7 16 17 7 29 7c10 0 17 6 21 14C54 13 61 7 71 7c12 0 22 9 22 23 0 17-13 34-43 60z"/>',
    R: '<path d="M50 3c9 20 21 34 37 47-16 13-28 27-37 47C41 77 29 63 13 50 29 37 41 23 50 3z"/>',
    P: '<path d="M50 5c8 20 41 34 41 57 0 13-9 20-19 20-8 0-14-4-17-10 1 10 4 18 10 23H35c6-5 9-13 10-23-3 6-9 10-17 10C18 82 9 75 9 62 9 39 42 25 50 5z"/>',
    K: '<path d="M50 5a21 21 0 0 1 18 32 21 21 0 1 1-13 33c1 11 4 19 10 25H35c6-6 9-14 10-25a21 21 0 1 1-13-33A21 21 0 0 1 50 5z"/>',
  };
  const farbe = (f) => (f === 'H' || f === 'R' ? ROT : SCHWARZ);
  const zeichen = (f, x, y, g, dreh) => `<g transform="translate(${x} ${y})${dreh ? ' rotate(180)' : ''} scale(${g / 100}) translate(-50 -50)">${FORM[f]}</g>`;
  const eckwert = (c) => ({ X: '10', B: 'J', D: 'Q' }[c[1]] || c[1]); // J und Q wie auf den Kartenbildern
  const L = 128, M = 170, N = 212; // Spalten
  const AUGEN = {
    2: [[M, 130], [M, 470]], 3: [[M, 130], [M, 300], [M, 470]], 4: [[L, 150], [N, 150], [L, 450], [N, 450]], 5: [[L, 150], [N, 150], [M, 300], [L, 450], [N, 450]],
    6: [[L, 150], [N, 150], [L, 300], [N, 300], [L, 450], [N, 450]], 7: [[L, 150], [N, 150], [M, 225], [L, 300], [N, 300], [L, 450], [N, 450]],
    8: [[L, 150], [N, 150], [M, 225], [L, 300], [N, 300], [M, 375], [L, 450], [N, 450]], 9: [[L, 130], [N, 130], [L, 243], [N, 243], [M, 300], [L, 357], [N, 357], [L, 470], [N, 470]],
    X: [[L, 130], [N, 130], [M, 187], [L, 243], [N, 243], [L, 357], [N, 357], [M, 413], [L, 470], [N, 470]],
  };
  /** Halbe Figur, die untere Hälfte ist dieselbe auf dem Kopf. */
  function figur(c) {
    const f = farbe(c[0]), k = c[1], haut = '#f2cfa6', haar = k === 'K' ? '#8a8073' : k === 'D' ? '#7a3f16' : '#c98b32';
    const hut = {
      K: `<path d="M118 150l-6-52 26 22 32-36 32 36 26-22-6 52z" fill="${GOLD}" stroke="#6b4715" stroke-width="4"/><circle cx="170" cy="82" r="8" fill="${ROT}"/><rect x="116" y="146" width="108" height="14" fill="#8e6420"/>`,
      D: `<path d="M124 152c4-30 24-44 46-44s42 14 46 44z" fill="${GOLD}" stroke="#6b4715" stroke-width="4"/><circle cx="170" cy="104" r="9" fill="#e9dcc0" stroke="#6b4715" stroke-width="3"/><circle cx="140" cy="122" r="6" fill="${ROT}"/><circle cx="200" cy="122" r="6" fill="${ROT}"/>`,
      B: `<path d="M112 152c0-28 26-42 62-42s58 12 56 30c-1 10-12 12-20 12z" fill="${f}" stroke="#0004" stroke-width="3"/><path d="M212 124c20-32 24-46 20-60-18 12-28 30-30 52z" fill="${GOLD}" stroke="#6b4715" stroke-width="3"/>`,
    }[k];
    const haare = { K: `<path d="M124 156h92v46c0 40-18 62-46 62s-46-22-46-62z" fill="${haar}"/>`, D: `<path d="M122 150h96c10 40 10 74 2 104H120c-8-30-8-64 2-104z" fill="${haar}"/>`, B: `<path d="M124 150h92c6 26 6 46 2 62h-96c-4-16-4-36 2-62z" fill="${haar}"/>` }[k];
    const bart = k === 'K' ? `<path d="M140 214c12-8 20-8 30-2 10-6 18-6 30 2 0 26-12 44-30 44s-30-18-30-44z" fill="${haar}"/><path d="M158 222h24" stroke="#7a2a20" stroke-width="5" stroke-linecap="round"/>` : `<path d="M158 220c8 6 16 6 24 0" stroke="#a03326" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    return `${haare}<path d="M66 300c4-34 40-52 78-56h52c38 4 74 22 78 56z" fill="${f}"/><path d="M144 244l26 56 26-56z" fill="#f6ead0"/><path d="M66 300c4-34 40-52 78-56l14 56zM274 300c-4-34-40-52-78-56l-14 56z" fill="${GOLD}" opacity=".85"/><path d="M96 300c4-20 20-32 44-38l8 38zM244 300c-4-20-20-32-44-38l-8 38z" fill="${f}"/>
      <ellipse cx="170" cy="194" rx="37" ry="46" fill="${haut}"/><path d="M148 184h12M180 184h12" stroke="${SCHWARZ}" stroke-width="6" stroke-linecap="round"/><path d="M170 190v16h-7" stroke="#b98458" stroke-width="4" fill="none" stroke-linecap="round"/>${bart}${hut}`;
  }
  function gemalt(c) {
    const f = c[0], k = c[1], w = eckwert(c), ecke = `<text x="${w === '10' ? 54 : 48}" y="98" font-size="${w === '10' ? 92 : 104}" ${w === '10' ? 'textLength="88" lengthAdjust="spacingAndGlyphs"' : ''}>${w}</text>${zeichen(f, 48, 142, 62)}`;
    let mitte;
    if (k === 'A') mitte = zeichen(f, 170, 300, 190) + `<circle cx="170" cy="300" r="122" fill="none" stroke="${GOLD}" stroke-width="4"/><circle cx="170" cy="300" r="132" fill="none" stroke="${GOLD}" stroke-width="2"/>`;
    else if (AUGEN[k]) mitte = AUGEN[k].map(([x, y]) => zeichen(f, x, y, k < '7' ? 68 : 60, y > 300)).join('');
    else { const id = 'h' + c; mitte = `<rect x="86" y="62" width="168" height="476" rx="10" fill="#fbf3dd" stroke="${GOLD}" stroke-width="4"/><clipPath id="${id}"><rect x="88" y="64" width="164" height="236"/></clipPath><g clip-path="url(#${id})" fill="none">${figur(c)}</g><g transform="rotate(180 170 300)"><g clip-path="url(#${id})" fill="none">${figur(c)}</g></g><path d="M88 300h164" stroke="${GOLD}" stroke-width="4"/>`; }
    return `<svg class="kb" viewBox="0 0 340 600" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="340" height="600" rx="30" fill="#fffdf6"/><rect x="5" y="5" width="330" height="590" rx="26" fill="none" stroke="#d8ccb0" stroke-width="4"/><g fill="${farbe(f)}" font-family="Bricolage,system-ui,sans-serif" font-weight="700" text-anchor="middle">${mitte}${ecke}<g transform="rotate(180 170 300)">${ecke}</g></g></svg>`;
  }
  const RUECK = `<svg class="kb" viewBox="0 0 340 600" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><pattern id="bjr" width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="44" height="44" fill="#6d1119"/><path d="M22 0v44M0 22h44" stroke="#8f2029" stroke-width="10"/><circle cx="22" cy="22" r="6" fill="${GOLD}"/></pattern></defs><rect width="340" height="600" rx="30" fill="#fffdf6"/><rect x="18" y="18" width="304" height="564" rx="18" fill="url(#bjr)" stroke="${GOLD}" stroke-width="5"/><circle cx="170" cy="300" r="66" fill="#6d1119" stroke="${GOLD}" stroke-width="5"/><g fill="${GOLD}">${zeichen('P', 146, 278, 40)}${zeichen('H', 194, 278, 40)}${zeichen('R', 146, 324, 40)}${zeichen('K', 194, 324, 40)}</g></svg>`;
  let eigene = {};
  const vorrat = []; // hält die vorgeladenen Bilder fest
  const speicher = {};
  const bild = (n) => `<img class="kb" src="img/blackjack/${eigene[n]}" alt="" draggable="false">`;
  const bereit = fetch('img/blackjack/liste.json').then((r) => (r.ok ? r.json() : {})).then((l) => {
    eigene = l;
    // Bilder schon mal laden, damit beim Austeilen keine Karte leer aufblitzt
    setTimeout(() => { for (const n in l) { const b = new Image(); b.src = `img/blackjack/${l[n]}`; vorrat.push(b); } }, 300);
  }).catch(() => {});
  return {
    bereit,
    /** Große Karte */
    html: (c) => (eigene[R.datei(c)] ? bild(R.datei(c)) : (speicher[c] ??= gemalt(c))),
    rueck: () => (eigene.rueckseite ? bild('rueckseite') : RUECK),
    /** Kleine Karte für die Mitspieler: nur Wert und Farbe */
    mini: (c) => `<i class="mk${farbe(c[0]) === ROT ? ' rot' : ''}">${eckwert(c)}<svg viewBox="0 0 100 100" aria-hidden="true">${FORM[c[0]]}</svg></i>`,
  };
})();
