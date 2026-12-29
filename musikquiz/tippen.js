'use strict';
/*
 * Erkennt getippte Titel und Interpreten, und zwar kulant: Groß und klein, Umlaute, Satzzeichen, Klammern, „the“ und „feat.“
 * sind egal, Tippfehler erlaubt, und ein gut erkennbarer Teil reicht („teen spirit“, „grönemeyer“, „chilli peppers“).
 */
const { LIEDER } = require('./lieder');
const FUELL = new Set(['the', 'der', 'die', 'das', 'a', 'an', 'and', 'und', 'of', 'feat', 'ft', 'featuring', 'with', 'by', 'von', 'ein', 'eine', 'dj', 'mc']);
const KLEIN = new Set(['i', 'you', 'me', 'my', 'it', 'is', 'im', 'in', 'on', 'to', 'for', 'ich', 'du', 'mich', 'dich', 'mir', 'dir', 'ist', 'zu', 'be', 'we', 'your', 'dont', 'no', 'all', 'love', 'one', 'like', 'this', 'that', 'baby', 'liebe', 'want']);

const worte = (s) => String(s).toLowerCase().replace(/(\p{L})!(?=\p{L})/gu, '$1i').replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/æ/g, 'a').replace(/\$/g, 's').replace(/¥/g, 'y')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/(\p{L})[.’'`´*](?=\p{L})/gu, '$1').replace(/&|\+/g, ' und ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
/** Gleich klingende Schreibweisen zusammenlegen: ae/a, ph/f, ck/k, doppelte Buchstaben, y/i */
const laut = (w) => w.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u').replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/y/g, 'i').replace(/z/g, 's').replace(/([a-z])\1+/g, '$1');
const ohneFuell = (l) => { const r = l.filter((w) => !FUELL.has(w)); return r.length ? r : l; };

function abstand(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let v = Array.from({ length: b.length + 1 }, (_, i) => i), vv = null;
  for (let i = 1; i <= a.length; i++) {
    const n = [i];
    for (let j = 1; j <= b.length; j++) {
      n[j] = Math.min(v[j] + 1, n[j - 1] + 1, v[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (vv && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n[j] = Math.min(n[j], vv[j - 2] + 1); // Zahlendreher
    }
    vv = v; v = n;
  }
  return v[b.length];
}
const erlaubt = (n) => (n <= 3 ? 0 : n <= 7 ? 1 : n <= 11 ? 2 : n <= 15 ? 3 : Math.floor(n / 5)); // so viele Tippfehler sind drin
const aehnlich = (a, b) => { const x = laut(a), y = laut(b), m = erlaubt(Math.min(x.length, y.length)); return x === y || (m > 0 && abstand(x, y, m) <= m); };
const zusammen = (l) => l.join('');

/** Steht das Gesuchte irgendwo in der Eingabe? So darf man auch „Queen Bohemian Rhapsody“ auf einmal tippen. */
function enthalten(ein, ziel) {
  const z = zusammen(ziel);
  if (aehnlich(zusammen(ein), z)) return true;
  for (let i = 0; i < ein.length; i++) for (let j = i + 1; j <= ein.length; j++) {
    const teil = zusammen(ein.slice(i, j)); // mitten in einer längeren Eingabe sind kurze Namen nur genau richtig
    if (z.length >= 8 ? aehnlich(teil, z) : z.length >= 4 && laut(teil) === laut(z)) return true;
  }
  return false;
}

/* Wer genau einen anderen Titel oder Interpreten aus der Liste eintippt, meint den auch: „Billy Joel“ zählt nicht für Billy Idol. */
const glatt = (x) => laut(zusammen(ohneFuell(worte(x))));
const ohneKlammer = (t) => t.replace(/\([^)]*\)/g, ' ');
const TITEL = new Set(LIEDER.flatMap((l) => [glatt(l.titel), glatt(ohneKlammer(l.titel))])), NAMEN = new Set(LIEDER.map((l) => glatt(l.interpret)));
const formenVon = (t, trenner) => [t, ohneKlammer(t), ...[...t.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]), ...t.split(trenner)].map(glatt);
const TEILER = /\s*(?:&|,|\+|\/| feat\.? | vs\.? | x | und | and )\s*/i;
const meintAnderes = (eingabe, menge, formen) => menge.has(glatt(eingabe)) && !formen.includes(glatt(eingabe));

function titelStimmt(eingabe, titel) {
  const ein = worte(eingabe);
  if (!ein.length || meintAnderes(eingabe, TITEL, formenVon(titel, /[/:]| - /))) return false;
  const innen = [...titel.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]).filter((x) => !/remix|feat|part|pt\.|teil|version|vault|session/i.test(x)), aussen = titel.replace(/\([^)]*\)/g, ' ');
  for (const form of [titel, aussen, ...innen, ...titel.split(/[/:]| - /)]) {
    const w = worte(form); if (!w.length || (form !== titel && zusammen(w).length < 4)) continue;
    if (enthalten(ein, w) || enthalten(ohneFuell(ein), ohneFuell(w))) return true;
  }
  // Ein erkennbarer Teil reicht: die Hälfte vom Titel und mindestens zwei Wörter, oder ein Wort, das fast den ganzen Titel ausmacht
  const w = ohneFuell(worte(aussen)), alle = zusammen(w).length, treffer = w.filter((x) => ein.some((e) => aehnlich(e, x)));
  const anteil = zusammen(treffer).length / (alle || 1), stark = treffer.filter((x) => !KLEIN.has(x));
  const e = ohneFuell(ein), passend = e.filter((x) => w.some((y) => aehnlich(x, y))).length / e.length; // und die Eingabe darf nicht hauptsächlich etwas anderes sein
  return stark.length > 0 && passend >= 0.6 && ((treffer.length >= 2 && anteil >= 0.5) || anteil >= 0.72);
}

function interpretStimmt(eingabe, interpret) {
  const ein = worte(eingabe);
  if (!ein.length || meintAnderes(eingabe, NAMEN, formenVon(interpret, TEILER))) return false;
  const teile = [interpret, ...interpret.split(TEILER)];
  for (const form of teile) {
    const w = worte(form), o = ohneFuell(w), e = ohneFuell(ein);
    if (!w.length || (form !== interpret && zusammen(o).length < 3)) continue;
    if (enthalten(ein, w) || enthalten(ohneFuell(ein), o)) return true;
    if (w.length >= 3 && zusammen(ein) === w.map((x) => x[0]).join('')) return true; // RHCP, SOAD
    for (let i = 1; i < o.length; i++) { const ende = o.slice(i); if ((ende.length > 1 || ende[0].length >= 5 || (o.length === 2 && ende[0].length >= 4)) && aehnlich(zusammen(e), zusammen(ende))) return true; } // Nachname oder Ende vom Bandnamen
    if (o.length >= 3 && aehnlich(zusammen(e), zusammen(o.slice(0, 2))) && zusammen(o.slice(0, 2)).length >= 8) return true;
  }
  return false;
}
module.exports = { titelStimmt, interpretStimmt };
