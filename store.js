'use strict';
/*
 * Dauerhafter Speicher für laufende Partien und Statistik.
 *
 * Mit DATABASE_URL (zum Beispiel von Neon): in der Postgres-Datenbank, übersteht jeden Neustart.
 * Ohne: in Dateien im Ordner data/. Auf dem eigenen PC reicht das, kostenlose Render-Server vergessen sie beim Neustart.
 */
const fs = require('fs');
const path = require('path');

const DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const KEEP_DAYS = 14;                        // so lange lässt sich eine unterbrochene Partie fortsetzen
const SAVE_EVERY = Number(process.env.SAVE_MS) || 1500;
const FIELDS = ['partien', 'siege', 'bummerl', 'stiche'];
const key = (name) => name.toLowerCase();
const empty = (name) => ({ name, partien: 0, siege: 0, bummerl: 0, stiche: 0 });
const add = (a, b) => { for (const f of FIELDS) a[f] += b[f]; return a; };

/* ---------- Dateien ---------- */

const files = {
  read(name) { try { return JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') console.error(name, 'nicht lesbar:', e.message); return null; } },
  write(name, data) {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(path.join(DIR, name + '.neu'), JSON.stringify(data));
    fs.renameSync(path.join(DIR, name + '.neu'), path.join(DIR, name));
  },
};

function fileStore() {
  const stats = new Map((files.read('statistik.json') || []).map((e) => [key(e.name), e]));
  const limit = Date.now() - KEEP_DAYS * 864e5;
  const games = new Map(Object.entries(files.read('partien.json') || {}).filter(([, g]) => g.at > limit));
  return {
    async loadRoom(code) { return games.get(code)?.data || null; },
    async stats(names) { return names.map((n) => stats.get(key(n))).filter(Boolean).map((e) => ({ ...e })); },
    async save(deltas, rooms, gone) {
      if (deltas.length) { for (const d of deltas) { if (!stats.has(key(d.name))) stats.set(key(d.name), empty(d.name)); add(stats.get(key(d.name)), d); } files.write('statistik.json', [...stats.values()]); }
      if (rooms.length || gone.length) { for (const r of rooms) games.set(r.code, { at: Date.now(), data: r }); for (const c of gone) games.delete(c); files.write('partien.json', Object.fromEntries(games)); }
    },
  };
}

/* ---------- Datenbank ---------- */

function dbStore(url) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: url, max: 3, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 10_000, query_timeout: 15_000 });
  pool.on('error', () => {}); // ruhende Verbindung getrennt, die nächste Abfrage öffnet eine neue
  let ready = null;
  const prepare = () => (ready ??= (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS watten_statistik (id text PRIMARY KEY, name text NOT NULL, ${FIELDS.map((f) => `${f} integer NOT NULL DEFAULT 0`).join(', ')})`);
    await pool.query('CREATE TABLE IF NOT EXISTS watten_partien (code text PRIMARY KEY, data jsonb NOT NULL, geaendert timestamptz NOT NULL DEFAULT now())');
    await pool.query(`DELETE FROM watten_partien WHERE geaendert < now() - interval '${KEEP_DAYS} days'`);
  })().catch((e) => { ready = null; throw e; }));
  return {
    prepare,
    async loadRoom(code) { await prepare(); return (await pool.query('SELECT data FROM watten_partien WHERE code = $1', [code])).rows[0]?.data || null; },
    async stats(names) { await prepare(); return (await pool.query(`SELECT name, ${FIELDS.join(', ')} FROM watten_statistik WHERE id = ANY($1)`, [names.map(key)])).rows; },
    async save(deltas, rooms, gone) {
      await prepare();
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        // Es wird immer nur dazugezählt. So gehen alte Werte nie verloren, auch wenn das Lesen einmal scheitert.
        for (const d of deltas) {
          await c.query(`INSERT INTO watten_statistik AS s (id, name, ${FIELDS.join(', ')}) VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (id) DO UPDATE SET ${FIELDS.map((f) => `${f} = s.${f} + excluded.${f}`).join(', ')}`, [key(d.name), d.name, ...FIELDS.map((f) => d[f])]);
        }
        for (const r of rooms) await c.query('INSERT INTO watten_partien (code, data) VALUES ($1, $2) ON CONFLICT (code) DO UPDATE SET data = excluded.data, geaendert = now()', [r.code, JSON.stringify(r)]);
        if (gone.length) await c.query('DELETE FROM watten_partien WHERE code = ANY($1)', [gone]);
        await c.query('COMMIT');
        c.release();
      } catch (e) { c.release(e); throw e; }
    },
  };
}

/* ---------- Gemeinsamer Teil ---------- */

// Auch mit versehentlich mitkopierten Anführungszeichen oder „psql“ davor
const url = (/postgres(?:ql)?:\/\/[^\s'"]+/.exec(process.env.DATABASE_URL || '') || [])[0];
const backend = url ? dbStore(url) : fileStore();
let healthy = !url;
if (url) backend.prepare().then(() => { healthy = true; console.log('Datenbank verbunden, Partien und Statistik werden dauerhaft gespeichert.'); }, (e) => console.error('Datenbank nicht erreichbar:', e.message));
else if (process.env.DATABASE_URL) console.error('DATABASE_URL ist gesetzt, enthält aber keine Adresse, die mit postgresql:// beginnt.');

const deltas = new Map(), dirty = new Map(), gone = new Set(), cache = new Map();
let timer = null, running = null;

function schedule(ms = SAVE_EVERY) { if (!timer) timer = setTimeout(() => { timer = null; flush(); }, ms); }

/** Schreibt alles Offene. Klappt es nicht, bleibt es vorgemerkt und wird später wiederholt. */
async function flush() {
  if (running) { await running; }
  if (!deltas.size && !dirty.size && !gone.size) return;
  const d = [...deltas.values()], rooms = [...dirty.values()].map((r) => r.toJSON()), g = [...gone];
  const again = [...dirty];
  deltas.clear(); dirty.clear(); gone.clear();
  running = backend.save(d, rooms, g).then(() => {
    healthy = true;
    for (const x of d) if (cache.has(key(x.name))) add(cache.get(key(x.name)), x);
  }, (e) => {
    healthy = false;
    console.error('Speichern fehlgeschlagen, neuer Versuch folgt:', e.message);
    for (const x of d) { if (deltas.has(key(x.name))) add(deltas.get(key(x.name)), x); else deltas.set(key(x.name), x); }
    for (const [c, r] of again) if (!dirty.has(c) && !gone.has(c)) dirty.set(c, r);
    for (const c of g) if (!dirty.has(c)) gone.add(c);
    schedule(5000);
  }).finally(() => { running = null; });
  await running;
}

function count(name, change) {
  const k = key(name);
  if (!deltas.has(k)) deltas.set(k, empty(name));
  add(deltas.get(k), { ...empty(name), ...change });
  schedule();
}

module.exports = {
  trick(name) { count(name, { stiche: 1 }); },
  /** Eine Partie bis 15 ist aus. Wer verliert, bekommt ein Bummerl. */
  game(name, won) { count(name, { partien: 1, siege: won ? 1 : 0, bummerl: won ? 0 : 1 }); },
  async stats(names) {
    if (running) await running;
    try { for (const e of await backend.stats(names)) cache.set(key(e.name), { ...empty(e.name), ...e }); } catch (e) { healthy = false; console.error('Statistik nicht lesbar:', e.message); }
    return names.map((n) => { const x = { ...(cache.get(key(n)) || empty(n)), name: n }; const d = deltas.get(key(n)); return d ? add(x, d) : x; });
  },
  saveRoom(room) { gone.delete(room.code); dirty.set(room.code, room); schedule(); },
  dropRoom(code) { dirty.delete(code); gone.add(code); schedule(); },
  async loadRoom(code) { if (gone.has(code)) return null; if (running) await running; return backend.loadRoom(code); },
  get durable() { return url ? healthy : !process.env.RENDER; },
  flush,
};
