'use strict';
/*
 * Sucht zu einem Lied den Ausschnitt bei Deezer. Es wird nur die Adresse weitergegeben, gespeichert wird kein Ton.
 * Die Adressen laufen nach kurzer Zeit ab, deshalb wird erst kurz vor dem Abspielen gefragt.
 */
const API = process.env.DEEZER_API || 'https://api.deezer.com';
const nummern = new Map(); // Lied -> Nummer bei Deezer

const glatt = (s) => String(s).toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'`´]/g, '').replace(/&/g, ' und ').replace(/[^a-z0-9]+/g, ' ').trim();
const kern = (t) => glatt(String(t).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')) || glatt(t); // ohne Klammern
const FALSCH = /\b(karaoke|cover|tribute|instrumental|remix|rmx|mix|live|sped|slowed|nightcore|acoustic|akustik|unplugged|demo|version originally|made famous|style of|8d|rework|edit|re recorded|rerecorded|medley|neuaufnahme|mtv|jump cut|paris rmx|prolog|re recording|orchestral|orchester|piano|20(1[6-9]|2\d) version|2022)\b/;
const ERLAUBT = /\b((radio|single|vocal|party|original|7|album) )+(mix|edit|version)\b/g; // gewöhnliche Fassungen

/** Wie gut passt ein Treffer? 0: gar nicht */
function guete(t, lied) {
  if (!t || !t.preview) return 0;
  const ti = glatt(t.title), wer = glatt(t.artist?.name || ''), will = kern(lied.titel), wen = glatt(lied.interpret);
  if (!(` ${ti} `.includes(` ${will} `))) return 0;
  if (!(wer === wen || ` ${wer} `.includes(` ${wen} `) || (wer.length > 3 && ` ${wen} `.includes(` ${wer} `)))) return 0;
  if (/\b(tribute|karaoke|cover|covers)\b/.test(wer)) return 0;
  const extra = ` ${ti} ${glatt(t.album?.title || '')} `, erlaubt = glatt(lied.titel);
  let g = 10;
  if (kern(t.title) === will) g += 5;
  if (wer === wen) g += 3;
  if (FALSCH.test(ti.replace(ERLAUBT, ' ')) && !FALSCH.test(erlaubt)) return 0;
  if (/\bextended\b/.test(ti)) g -= 2;
  if (glatt(t.title.replace(/[([](feat|with|\d{4} remaster|remaster)[^)\]]*[)\]]/i, '')) === erlaubt) g += 1;
  if (/\b(karaoke|tribute|live|cover)\b/.test(extra) && !FALSCH.test(erlaubt)) g -= 3;
  return Math.max(0, g);
}

async function hol(pfad) {
  const r = await fetch(API + pfad, { signal: AbortSignal.timeout(5000), headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`Deezer ${r.status}`);
  const d = await r.json();
  if (d.error) throw new Error(`Deezer: ${d.error.message || d.error.type}`);
  return d;
}
const fertig = (t) => ({ ton: t.preview, cover: t.album?.cover_medium || null, link: t.link || null, nummer: t.id, treffer: `${t.title} / ${t.artist?.name}` });

/** { ton, cover, link } oder null, wenn es keinen Ausschnitt gibt. Wirft, wenn Deezer nicht erreichbar ist. */
async function finde(lied) {
  if (nummern.has(lied.id)) {
    const t = await hol(`/track/${nummern.get(lied.id)}`);
    if (t.preview) return fertig(t);
    nummern.delete(lied.id);
  }
  const q = (s) => encodeURIComponent(s), sauber = (s) => s.replace(/"/g, '');
  for (const suche of [`artist:"${sauber(lied.interpret)}" track:"${sauber(lied.titel.replace(/\([^)]*\)/g, '').trim() || lied.titel)}"`, `${lied.titel} ${lied.interpret}`]) {
    const d = await hol(`/search?limit=25&q=${q(suche)}`);
    let best = null, wert = 5; // darunter ist es ein Remix oder eine Coverversion
    for (const t of d.data || []) { const g = guete(t, lied); if (g > wert) { best = t; wert = g; } }
    if (best) { nummern.set(lied.id, best.id); return fertig(best); }
  }
  return null;
}
const genau = (nummer) => hol(`/track/${nummer}`);
module.exports = { finde, guete, glatt, genau };
