'use strict';
/* Figuren am Tisch: übereinanderliegende Felder eines Bogens aus avatare/, siehe AVATARE in zeichen.js. */
const Figuren = (() => {
  const EBENEN = ['tisch', 'schulter-r', 'schulter-l', 'rahmen', 'lid-r', 'lid-l', 'mund', 'kuss', 'hoch'];
  const busy = new WeakMap();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const info = (id) => ZEICHEN.AVATARE.find((a) => a.id === id) || ZEICHEN.AVATARE[0];

  /** Nur das Profilbild, ohne Bewegung. */
  function bild(id) {
    const i = document.createElement('span'), n = ZEICHEN.AVATARE.indexOf(info(id)), b = document.createElement('i');
    i.className = 'portrait'; i.setAttribute('role', 'img'); i.setAttribute('aria-label', info(id).name);
    b.style.backgroundPosition = `${(n % 6) * 20}% ${Math.floor(n / 6) * 50}%`; i.append(b); return i;
  }
  function make(id) {
    const a = info(id), d = document.createElement('div'), in_ = document.createElement('div');
    d.className = 'fig'; in_.className = 'f-innen';
    EBENEN.forEach((e, n) => {
      const i = document.createElement('i'); i.className = 'f-' + e;
      i.style.backgroundImage = `url(avatare/${a.id}.webp?v=2)`; i.style.backgroundPosition = `${((n % 4) * 100) / 3}% ${Math.floor(n / 4) * 50}%`; in_.append(i);
    });
    part(in_, 'kuss').style.transformOrigin = `${a.kuss[0]}% ${a.kuss[1]}%`;
    d.append(in_); idle(d);
    return d;
  }
  const part = (d, c) => d.querySelector('.f-' + c);
  const anim = (e, frames, ms) => { if (e) e.animate(frames, { duration: ms, easing: 'ease-in-out' }); };
  const zeig = (d, c, ms) => anim(part(d, c), [{ opacity: 1 }, { opacity: 1 }], ms);
  const shrug = (d, side) => anim(part(d, 'schulter-' + side), [
    { opacity: 1, transform: 'translateY(0)' }, { opacity: 1, transform: 'translateY(-10%)', offset: 0.25 }, { opacity: 1, transform: 'translateY(-10%)', offset: 0.5 },
    { opacity: 1, transform: 'translateY(0)', offset: 0.75 }, { opacity: 1, transform: 'translateY(0)' }], ZEICHEN.DAUER);

  const GESTEN = {
    kuss(d) {
      zeig(d, 'mund', ZEICHEN.DAUER);
      anim(part(d, 'kuss'), [{ opacity: 1, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1.45)', offset: 0.35 }, { opacity: 1, transform: 'scale(1.45)', offset: 0.7 }, { opacity: 1, transform: 'scale(.7)' }], ZEICHEN.DAUER);
    },
    augeRechts(d) { zeig(d, 'lid-r', ZEICHEN.DAUER * 0.9); },
    hoch(d) {
      zeig(d, 'hoch', ZEICHEN.DAUER);
      anim(part(d, 'innen'), [{ transform: 'perspective(420px) rotateX(0)' }, { transform: 'perspective(420px) rotateX(32deg)', offset: 0.25 }, { transform: 'perspective(420px) rotateX(32deg)', offset: 0.75 }, { transform: 'perspective(420px) rotateX(0)' }], ZEICHEN.DAUER);
    },
    augeLinks(d) { zeig(d, 'lid-l', ZEICHEN.DAUER * 0.9); },
  };

  /** Spielt ein Zeichen ab: erst rechte Schulter, dann linke, oder die Geste einer Kritischen. */
  async function sign(d, m) {
    if (!d) return;
    busy.set(d, true); d.classList.add('deutet'); // kommt kurz näher, damit man es auch am Handy erkennt
    try {
      await wait(150);
      if (m.krit) { GESTEN[(ZEICHEN.KRITISCHE_ZEICHEN[m.krit] || ZEICHEN.WEITERE_ZEICHEN[m.krit]).geste](d); await wait(ZEICHEN.DAUER); }
      if (m.right) { shrug(d, 'r'); await wait(ZEICHEN.DAUER); }
      for (let i = 0; i < m.left; i++) { shrug(d, 'l'); await wait(ZEICHEN.DAUER); }
    } finally { d.classList.remove('deutet'); await wait(400); busy.set(d, false); }
  }

  /** Von allein: beide Augen blinzeln gleichzeitig, die Figur wippt leicht. Nie Schulter, ein Auge, Kuss oder Blick nach oben. */
  async function idle(d) {
    await wait(300);
    while (d.isConnected) {
      await wait(2200 + Math.random() * 3800);
      if (busy.get(d) || document.hidden) continue;
      if (Math.random() < 0.72) { zeig(d, 'lid-r', 130); zeig(d, 'lid-l', 130); }
      else if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const a = (Math.random() < 0.5 ? -1 : 1) * 2.5;
        anim(part(d, 'innen'), [{ transform: 'rotate(0)' }, { transform: `rotate(${a}deg)`, offset: 0.3 }, { transform: `rotate(${a}deg)`, offset: 0.7 }, { transform: 'rotate(0)' }], 1900);
      }
    }
  }
  return { make, sign, bild, info };
})();

/* Bilder der drei gezeichneten Emotes */
const EmoteBilder = (() => {
  const g = (b) => `<svg viewBox="0 0 64 64" aria-hidden="true"><g stroke="#2a180c" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${b}</g></svg>`;
  return {
    krug: g('<path d="M44 26h7c8 0 8 22 0 22h-7" fill="none" stroke-width="7"/><path d="M44 26h7c8 0 8 22 0 22h-7" fill="none" stroke="#e9eef0" stroke-width="3"/><path d="M14 20h32l-2 38H16z" fill="#eda323"/><path d="M22 28v22M30 28v22M38 28v22" stroke="#f9d06f" stroke-width="3.5"/><path d="M11 20c-3-8 6-12 10-8 3-7 15-7 17 0 6-3 13 2 10 9-2 5-7 3-9 1-2 5-8 5-10 1-3 5-9 4-10 0-3 2-7 1-8-3z" fill="#fffaf0"/>'),
    faust: g('<path d="M4 54h56v7H4z" fill="#8a5426"/><path d="M8 48l-5-4M56 48l5-4M12 42l-3-6M52 42l3-6" stroke="#e8b23a" stroke-width="3.4"/><path d="M30 4h18v18H30z" fill="#2f5f9e" transform="rotate(10 39 13)"/><path d="M17 28c0-5 4-7 8-6l21-1c5 0 7 4 7 8v14c0 6-4 10-10 10H27c-7 0-10-5-10-11z" fill="#f3cda3"/><path d="M25 53c-3-3-3-7-2-11M33 54c-3-3-3-8-2-12M42 54c-3-3-3-8-2-12M18 38c7 5 22 5 30-1" fill="none"/>'),
    unter: g('<path d="M13 26C10 44 14 56 20 58h24c6-2 10-14 7-32z" fill="#6b3f1c"/><path d="M17 24h30v14c0 11-7 18-15 18s-15-7-15-18z" fill="#f3cda3"/><path d="M20 33c2-4 6-4 8 0M36 33c2-4 6-4 8 0" fill="none" stroke-width="3"/><path d="M22 40h20c0 8-4 12-10 12s-10-4-10-12z" fill="#7a1c1c"/><path d="M23 40h18v3.5H23z" fill="#fff" stroke-width="1.5"/><path d="M12 24c-1-13 8-18 21-18 12 0 21 6 19 17-12-6-28-6-40 1z" fill="#b3352b"/><path d="M11 25c12-8 30-8 42-1v4c-12-6-30-6-42 1z" fill="#dba42e"/><path d="M48 13c2-8 8-11 14-10 0 8-5 13-12 14z" fill="#2f6b35"/>'),
  };
})();
