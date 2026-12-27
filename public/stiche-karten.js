'use strict';
/*
 * Karten für das Stich-Ansage-Spiel. Liegt ein eigenes Bild in img/stiche/, wird es gezeigt, sonst ein gezeichneter Platzhalter.
 * Jede Farbe hat auch ein Symbol: Rot Flamme, Blau Dreizack, Grün Blatt, Gelb Schwingen.
 * Alle Karten sind 351 zu 450, breiter als bei Watten.
 */
const WKarten = (() => {
  const R = WREGELN;
  const PFAD = {
    R: 'M12.500 1.500c.8 4.300 6.500 6.600 6.500 13a7 7 0 0 1-14 0c0-3.400 2.300-4.700 2.500-8 1.900 1 2.900 2.400 3 4.300 1.700-2.500 2.400-5.700 2-9.300z',
    B: 'M10.700 22.500v-8.700C6.900 13.300 4.500 11 4.500 7.500V5.600L2.700 6.900 5.600 1.300l2.900 5.600-1.500-1.100v1.700c0 2.100 1.300 3.400 3.700 3.800V5.200L8.900 6.500 12 .5l3.100 6-1.800-1.300v6.100c2.400-.4 3.700-1.700 3.700-3.800V5.800l-1.500 1.100 2.900-5.600 2.900 5.600-1.800-1.300v1.900c0 3.500-2.400 5.800-6.200 6.300v8.700z',
    G: 'M20.500 2.500C9.500 2.500 3.500 8 3.500 14c0 2 .6 3.700 1.600 5L3 22.500h2.700l1.500-2.100c1 .4 2.100.6 3.300.6 6.500 0 11-7 10-18.500z',
    Y: 'M12 23l-4-5.200-5-1.300 1.700-1.700L1.300 12l2.200-1L.8 5.200c4.600.4 7.800 2.200 9.500 5.800L12 3l1.700 8c1.700-3.600 4.900-5.400 9.500-5.800L20.500 11l2.200 1-3.400 2.800 1.700 1.700-5 1.300z',
    S: 'M12 1.500l3.200 6.900 7.500.9-5.500 5.200 1.400 7.500-6.600-3.700L5.400 22l1.400-7.500L1.300 9.300l7.500-.9z', // Stern, nur Verzierung
  };
  const TON = { R: ['#a5201b', '#fff'], B: ['#1b4c9a', '#fff'], G: ['#17672f', '#fff'], Y: ['#eab22a', '#23150a'], Z: ['#3c1d6b', '#ffd76a'], N: ['#efe3c6', '#5a1f14'] };
  const HUT = '<path d="M175 210l70 175H95z" fill="#ffd76a"/><path d="M175 210c-10 60-40 120-80 175h40z" fill="#fff" opacity=".35"/><ellipse cx="170" cy="392" rx="112" ry="24" fill="#ffd76a"/><path transform="translate(140 300) scale(2.500)" fill="#3c1d6b" d="' + PFAD.S + '"/>';
  const KAPPE = '<g stroke="#5a1f14" stroke-width="7" stroke-linejoin="round"><path d="M85 385c-5-70-45-75-40-140 45 5 70 40 80 75 10-60 25-90 45-120 20 30 35 60 45 120 10-35 35-70 80-75 5 65-35 70-40 140z" fill="#c2372c"/><path d="M125 320c10-60 25-90 45-120 20 30 35 60 45 120l-20 65h-50z" fill="#eab22a"/><path d="M75 385h190v30H75z" fill="#23703a"/><circle cx="45" cy="240" r="17" fill="#ffd76a"/><circle cx="170" cy="194" r="17" fill="#ffd76a"/><circle cx="295" cy="240" r="17" fill="#ffd76a"/></g>';
  const uri = (inhalt) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 436" font-family="Arial,Helvetica,sans-serif" font-weight="bold">${inhalt}</svg>`)}`;
  const ecktext = (c) => (R.istZahl(c) ? String(R.wert(c)) : c[0]);
  const symbol = (f, cls = '') => `<svg viewBox="0 0 24 24" class="sym ${cls}" aria-hidden="true"><path d="${PFAD[f]}"/></svg>`;

  function platzhalter(c) {
    const rahmen = (f) => `<rect x="9" y="9" width="322" height="418" rx="22" fill="none" stroke="${f}" stroke-width="8"/>`;
    if (c === 'back') { // Rückseite: goldener Kompassstern auf Nachtblau
      const G = '#d9a441', H = '#f6d58a', T = '#7d5520', grad = (w, r) => [170 + Math.sin(w * Math.PI / 180) * r, 218 - Math.cos(w * Math.PI / 180) * r].map((v) => v.toFixed(1)).join(' ');
      const zacke = (w, lang, kurz) => `<path d="M170 218L${grad(w - 45, kurz)} ${grad(w, lang)}z" fill="${H}"/><path d="M170 218L${grad(w + 45, kurz)} ${grad(w, lang)}z" fill="${T}"/>`;
      const strahlen = [...Array(24).keys()].map((k) => `M${grad(k * 15, 100)}L${grad(k * 15, 112)}`).join('');
      const sterne = [[70, 92], [128, 62], [212, 62], [270, 92], [52, 160], [288, 160], [52, 276], [288, 276], [70, 344], [128, 374], [212, 374], [270, 344]];
      const netz = 'M52 160L70 92 128 62 170 92 212 62 270 92 288 160M52 276L70 344 128 374 170 344 212 374 270 344 288 276M52 160L30 218 52 276M288 160L310 218 288 276';
      const ecken = [[1, 1, 0, 0], [-1, 1, 340, 0], [1, -1, 0, 436], [-1, -1, 340, 436]].map(([x, y, u, v]) => `<path transform="matrix(${x} 0 0 ${y} ${u} ${v})" d="M26 74C26 44 44 26 74 26M26 58C40 58 58 40 58 26"/>`).join('');
      return uri(`<rect width="340" height="436" rx="26" fill="#0b1424"/><circle cx="170" cy="218" r="165" fill="#14284a" opacity=".6"/>${rahmen(G)}<g fill="none" stroke="${G}" stroke-width="3"><rect x="24" y="24" width="292" height="388" rx="12" stroke-width="2"/>${ecken}<path d="${netz}" stroke-width="1.5" opacity=".6"/><circle cx="170" cy="218" r="100"/><circle cx="170" cy="218" r="112" stroke-width="2"/><path d="${strahlen}" stroke-width="2"/></g><g fill="${H}">${sterne.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4"/>`).join('')}</g>${[45, 135, 225, 315].map((w) => zacke(w, 78, 26)).join('')}${[0, 90, 180, 270].map((w) => zacke(w, 130, 24)).join('')}`);
    }
    const [bg, fg] = TON[c[0]], z = R.istZahl(c), ecke = `<text x="28" y="98" font-size="96" letter-spacing="-5">${ecktext(c)}</text>${z ? `<path transform="translate(30 112) scale(2.300)" d="${PFAD[c[0]]}"/>` : ''}`;
    const mitte = z ? `<path transform="translate(98 146) scale(6)" d="${PFAD[c[0]]}" opacity=".95"/>` : `<g transform="translate(26 -28) scale(.85)">${c[0] === 'Z' ? HUT : KAPPE}</g>`;
    return uri(`<rect width="340" height="436" rx="26" fill="${bg}"/>${rahmen('#d99a2b')}<g fill="${fg}">${mitte}${ecke}<g transform="rotate(180 170 218)">${ecke}</g></g>`);
  }
  const cache = {};
  const ersatz = (c) => (cache[c] ??= platzhalter(c));

  let bilder = {};
  /** Welche eigenen Bilder gibt es? Erst danach zeigen. Klappt es nicht, bleiben die Platzhalter. */
  const bereit = fetch('img/stiche/liste.json').then((r) => r.json()).then((l) => { bilder = l; }).catch(() => {});
  const datei = (c) => (c === 'back' ? 'rueckseite' : R.datei(c));
  document.addEventListener('error', (e) => { const c = e.target.dataset && e.target.dataset.wk; if (c && !e.target.dataset.ersatz) { e.target.dataset.ersatz = 1; delete bilder[datei(c)]; e.target.src = ersatz(c); } }, true);

  function html(c) {
    const d = datei(c);
    return `<img class="kb wk" src="${d in bilder ? `img/stiche/${d}.webp?v=${bilder[d]}` : ersatz(c)}" data-wk="${c}" alt="" draggable="false">`;
  }
  /** Alle Bilder schon am Tisch laden, damit im Spiel keine Karte nachlädt. */
  let geladen = null;
  const laden = () => { geladen ??= bereit.then(() => Object.entries(bilder).map(([d, v]) => { const i = new Image(); i.src = `img/stiche/${d}.webp?v=${v}`; return i; })); };
  return { html, symbol, bereit, laden, get back() { return html('back'); } };
})();
