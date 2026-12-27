'use strict';
/* Runde Figuren, die es nur in diesem Spiel gibt. Gleiche Aufrufe wie figuren.js, nur ohne Zeichen. */
const WFiguren = (() => {
  const LISTE = WREGELN.FIGUREN, nr = (id) => Math.max(0, LISTE.findIndex((a) => a.id === id));
  function bild(id) {
    const n = nr(id), s = document.createElement('span'), i = document.createElement('i');
    s.className = 'portrait rund'; s.setAttribute('role', 'img'); s.setAttribute('aria-label', LISTE[n].name);
    i.style.backgroundPosition = `${((n % 8) * 100) / 7}% ${Math.floor(n / 8) * 25}%`; s.append(i); return s;
  }
  function make(id) { const d = document.createElement('div'); d.className = 'fig'; d.append(bild(id)); return d; }
  return { bild, make };
})();
