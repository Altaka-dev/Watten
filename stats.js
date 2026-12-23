'use strict';
/*
 * Statistik pro Spielername. Gespeichert wird in data/statistik.json.
 * Achtung: Kostenlose Render-Server verlieren ihre Dateien bei jedem Neustart. Für dauerhafte Werte dort
 * braucht es eine Datenbank; dann müssen nur load() und write() ausgetauscht werden.
 */
const fs = require('fs');
const path = require('path');

const DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILE = path.join(DIR, 'statistik.json');
const data = new Map();
let timer = null;

function load() {
  try { for (const e of JSON.parse(fs.readFileSync(FILE, 'utf8'))) data.set(e.name.toLowerCase(), e); }
  catch (e) { if (e.code !== 'ENOENT') console.error('Statistik nicht lesbar:', e.message); }
}
function write() {
  clearTimeout(timer); timer = null;
  try {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE + '.neu', JSON.stringify([...data.values()]));
    fs.renameSync(FILE + '.neu', FILE);
  } catch (e) { console.error('Statistik nicht gespeichert:', e.message); }
}
function entry(name) {
  const k = name.toLowerCase();
  if (!data.has(k)) data.set(k, { name, partien: 0, siege: 0, bummerl: 0, stiche: 0 });
  return data.get(k);
}
function changed() { if (!timer) timer = setTimeout(write, 1000); }

module.exports = {
  trick(name) { entry(name).stiche++; changed(); },
  /** Eine Partie bis 15 ist aus. Wer verliert, bekommt ein Bummerl. */
  game(name, won) { const e = entry(name); e.partien++; if (won) e.siege++; else e.bummerl++; changed(); },
  get(name) { return data.get(name.toLowerCase()) || { name, partien: 0, siege: 0, bummerl: 0, stiche: 0 }; },
  durable: !process.env.RENDER,
  flush() { if (timer) write(); },
};
load();
