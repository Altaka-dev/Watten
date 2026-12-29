'use strict';
/*
 * Dauerhafter Speicher für laufende Partien, Spielerkonten, Statistik und den Verlauf fertiger Partien.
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
const SFELDER = ['partien', 'siege', 'untergegangen', 'einunddreissig', 'feuer', 'leben']; // Schwimmen, eigene Tabelle
// Stich-Ansage-Spiel, eigene Tabelle: die einen Zahlen werden addiert, bei den andern zählt der höchste Wert (null: noch keiner)
const WSUMME = ['partien', 'siege', 'ansagen', 'treffer'], WMAX = ['endstand', 'runde'], WFELDER = [...WSUMME, ...WMAX];
// Schafkopf, eigene Tabelle, nach demselben Muster
const KSUMME = ['spiele', 'siege', 'punkte', 'sauspiele', 'wenze', 'soli', 'schneider'], KMAX = ['gewinn'], KFELDER = [...KSUMME, ...KMAX];
// Blackjack, eigene Tabelle, nach demselben Muster
const BSUMME = ['haende', 'gewonnen', 'blackjacks'], BMAX = ['abend', 'runde'], BFELDER = [...BSUMME, ...BMAX];
const VERLAUF_MAX = 2000;                    // so viele Partien fließen höchstens in die Auswertung ein
const key = (name) => name.toLowerCase();
const empty = (name) => ({ name, partien: 0, siege: 0, bummerl: 0, stiche: 0 });
const sLeer = () => Object.fromEntries(SFELDER.map((f) => [f, 0]));
const sAdd = (a, b) => { for (const f of SFELDER) a[f] += b[f] || 0; return a; };
const wLeer = () => ({ ...Object.fromEntries(WSUMME.map((f) => [f, 0])), endstand: null, runde: null });
const wAdd = (a, b) => { for (const f of WSUMME) a[f] += b[f] || 0; for (const f of WMAX) if (b[f] != null && (a[f] == null || b[f] > a[f])) a[f] = b[f]; return a; };
const kLeer = () => ({ ...Object.fromEntries(KSUMME.map((f) => [f, 0])), gewinn: null });
const kAdd = (a, b) => { for (const f of KSUMME) a[f] += b[f] || 0; for (const f of KMAX) if (b[f] != null && (a[f] == null || b[f] > a[f])) a[f] = b[f]; return a; };
const bLeer = () => ({ ...Object.fromEntries(BSUMME.map((f) => [f, 0])), abend: null, runde: null });
const bAdd = (a, b) => { for (const f of BSUMME) a[f] += b[f] || 0; for (const f of BMAX) if (b[f] != null && (a[f] == null || b[f] > a[f])) a[f] = b[f]; return a; };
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
  const stats = new Map((files.read('statistik.json') || []).map((e) => [e.id || key(e.name), e])); // alte Einträge ohne Konto liegen unter dem Namen
  const k = { spieler: [], geraete: {}, ...files.read('konten.json') };
  const verlauf = files.read('verlauf.json') || [];
  const schwimmen = new Map((files.read('schwimmen.json') || []).map((e) => [e.id, e]));
  const stiche = new Map((files.read('stiche.json') || []).map((e) => [e.id, e]));
  const schafkopf = new Map((files.read('schafkopf.json') || []).map((e) => [e.id, e]));
  const blackjack = new Map((files.read('blackjack.json') || []).map((e) => [e.id, e]));
  const sichern = () => files.write('konten.json', k);
  const statsSichern = () => files.write('statistik.json', [...stats.values()]);
  const kopie = (u) => (u ? { ...u } : null);
  const limit = Date.now() - KEEP_DAYS * 864e5;
  const games = new Map(Object.entries(files.read('partien.json') || {}).filter(([, g]) => g.at > limit));
  return {
    async loadRoom(code) { return games.get(code)?.data || null; },
    async stats(ids) { return ids.map((id) => stats.get(id)).filter(Boolean).map((e) => ({ ...e })); },
    async verlauf(id) { return verlauf.filter((v) => v.spieler.includes(id)).slice(-VERLAUF_MAX).reverse(); },
    async namen(ids) { return Object.fromEntries(k.spieler.filter((u) => ids.includes(u.id)).map((u) => [u.id, u.name])); },
    async nachName(name) { return kopie(k.spieler.find((u) => key(u.name) === key(name))); },
    async nachGeraet(h) { return kopie(k.spieler.find((u) => u.id === k.geraete[h])); },
    async anlegen({ id, name, pin }) {
      if (k.spieler.some((u) => key(u.name) === key(name))) return false;
      k.spieler.push({ id, name, pin }); sichern();
      const alt = stats.get(key(name));
      if (alt) { stats.delete(key(name)); stats.set(id, { ...alt, id, name }); statsSichern(); }
      return true;
    },
    async umbenennen(id, name) {
      if (k.spieler.some((u) => u.id !== id && key(u.name) === key(name))) return false;
      k.spieler.find((u) => u.id === id).name = name; sichern();
      if (stats.has(id)) { stats.get(id).name = name; statsSichern(); }
      return true;
    },
    async setzePin(id, pin) { k.spieler.find((u) => u.id === id).pin = pin; sichern(); },
    async geraetDazu(h, id) { k.geraete[h] = id; sichern(); },
    async geraetWeg(h) { delete k.geraete[h]; sichern(); },
    async andereGeraeteWeg(id, h) { for (const x of Object.keys(k.geraete)) if (k.geraete[x] === id && x !== h) delete k.geraete[x]; sichern(); },
    async schwimmen(ids) { return ids.map((id) => schwimmen.get(id)).filter(Boolean).map((e) => ({ ...e })); },
    async stiche(ids) { return ids.map((id) => stiche.get(id)).filter(Boolean).map((e) => ({ ...e })); },
    async schafkopf(ids) { return ids.map((id) => schafkopf.get(id)).filter(Boolean).map((e) => ({ ...e })); },
    async blackjack(ids) { return ids.map((id) => blackjack.get(id)).filter(Boolean).map((e) => ({ ...e })); },
    async save(deltas, rooms, gone, partien, sDeltas, wDeltas, kDeltas, bDeltas) {
      if (bDeltas.length) { for (const d of bDeltas) blackjack.set(d.id, bAdd(blackjack.get(d.id) || { id: d.id, ...bLeer() }, d)); files.write('blackjack.json', [...blackjack.values()]); }
      if (kDeltas.length) { for (const d of kDeltas) schafkopf.set(d.id, kAdd(schafkopf.get(d.id) || { id: d.id, ...kLeer() }, d)); files.write('schafkopf.json', [...schafkopf.values()]); }
      if (wDeltas.length) { for (const d of wDeltas) stiche.set(d.id, wAdd(stiche.get(d.id) || { id: d.id, ...wLeer() }, d)); files.write('stiche.json', [...stiche.values()]); }
      if (sDeltas.length) { for (const d of sDeltas) schwimmen.set(d.id, sAdd(schwimmen.get(d.id) || { id: d.id, ...sLeer() }, d)); files.write('schwimmen.json', [...schwimmen.values()]); }
      if (deltas.length) { for (const d of deltas) { if (!stats.has(d.id)) stats.set(d.id, { ...empty(d.name), id: d.id }); add(stats.get(d.id), d); } statsSichern(); }
      if (partien.length) { verlauf.push(...partien); files.write('verlauf.json', verlauf); }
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
    await pool.query('CREATE TABLE IF NOT EXISTS watten_spieler (id text PRIMARY KEY, name text NOT NULL, schluessel text NOT NULL UNIQUE, pin text, angelegt timestamptz NOT NULL DEFAULT now())');
    await pool.query('CREATE TABLE IF NOT EXISTS watten_geraete (schluessel text PRIMARY KEY, spieler text NOT NULL REFERENCES watten_spieler (id) ON DELETE CASCADE, angelegt timestamptz NOT NULL DEFAULT now())');
    await pool.query('CREATE TABLE IF NOT EXISTS watten_verlauf (id text PRIMARY KEY, zeit timestamptz NOT NULL, sieger integer NOT NULL, punkte integer[] NOT NULL, spieler text[] NOT NULL, namen text[] NOT NULL)');
    await pool.query(`CREATE TABLE IF NOT EXISTS schwimmen_statistik (id text PRIMARY KEY, ${SFELDER.map((f) => `${f} integer NOT NULL DEFAULT 0`).join(', ')})`);
    await pool.query(`CREATE TABLE IF NOT EXISTS stiche_statistik (id text PRIMARY KEY, ${WSUMME.map((f) => `${f} integer NOT NULL DEFAULT 0`).join(', ')}, ${WMAX.map((f) => `${f} integer`).join(', ')})`);
    await pool.query(`CREATE TABLE IF NOT EXISTS schafkopf_statistik (id text PRIMARY KEY, ${KSUMME.map((f) => `${f} integer NOT NULL DEFAULT 0`).join(', ')}, ${KMAX.map((f) => `${f} integer`).join(', ')})`);
    await pool.query(`CREATE TABLE IF NOT EXISTS blackjack_statistik (id text PRIMARY KEY, ${BSUMME.map((f) => `${f} integer NOT NULL DEFAULT 0`).join(', ')}, ${BMAX.map((f) => `${f} bigint`).join(', ')})`);
    await pool.query(`ALTER TABLE blackjack_statistik ${BMAX.map((f) => `ALTER COLUMN ${f} TYPE bigint`).join(', ')}`); // ohne Einsatzgrenze werden die Gewinne groß
    await pool.query('CREATE INDEX IF NOT EXISTS watten_verlauf_spieler ON watten_verlauf USING gin (spieler)');
    await pool.query(`DELETE FROM watten_partien WHERE geaendert < now() - interval '${KEEP_DAYS} days'`);
  })().catch((e) => { ready = null; throw e; }));
  const q = async (sql, werte) => { await prepare(); return (await pool.query(sql, werte)).rows; };
  /** Mehrere Schritte ganz oder gar nicht. */
  async function zusammen(fn) {
    await prepare();
    const c = await pool.connect();
    try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); c.release(); return r; } catch (e) { c.release(e); throw e; }
  }
  const vergeben = (e) => { if (e.code === '23505') return false; throw e; };
  return {
    prepare,
    async loadRoom(code) { await prepare(); return (await pool.query('SELECT data FROM watten_partien WHERE code = $1', [code])).rows[0]?.data || null; },
    async stats(ids) { return q(`SELECT id, name, ${FIELDS.join(', ')} FROM watten_statistik WHERE id = ANY($1)`, [ids]); },
    async verlauf(id) { return q('SELECT zeit, sieger, punkte, spieler, namen FROM watten_verlauf WHERE spieler @> ARRAY[$1]::text[] ORDER BY zeit DESC LIMIT $2', [id, VERLAUF_MAX]); },
    async namen(ids) { return Object.fromEntries((await q('SELECT id, name FROM watten_spieler WHERE id = ANY($1)', [ids])).map((u) => [u.id, u.name])); },
    async nachName(name) { return (await q('SELECT id, name, pin FROM watten_spieler WHERE schluessel = $1', [key(name)]))[0] || null; },
    async nachGeraet(h) { return (await q('SELECT s.id, s.name FROM watten_geraete g JOIN watten_spieler s ON s.id = g.spieler WHERE g.schluessel = $1', [h]))[0] || null; },
    /** Legt das Konto an und übernimmt die bisherige Statistik, die noch unter dem Namen liegt. */
    async anlegen({ id, name, pin }) {
      return zusammen(async (c) => {
        await c.query('INSERT INTO watten_spieler (id, name, schluessel, pin) VALUES ($1, $2, $3, $4)', [id, name, key(name), pin]);
        await c.query('UPDATE watten_statistik SET id = $1, name = $2 WHERE id = $3', [id, name, key(name)]);
        return true;
      }).catch(vergeben);
    },
    async umbenennen(id, name) {
      return zusammen(async (c) => {
        await c.query('UPDATE watten_spieler SET name = $2, schluessel = $3 WHERE id = $1', [id, name, key(name)]);
        await c.query('UPDATE watten_statistik SET name = $2 WHERE id = $1', [id, name]);
        return true;
      }).catch(vergeben);
    },
    async setzePin(id, pin) { await q('UPDATE watten_spieler SET pin = $2 WHERE id = $1', [id, pin]); },
    async geraetDazu(h, id) { await q('INSERT INTO watten_geraete (schluessel, spieler) VALUES ($1, $2)', [h, id]); },
    async geraetWeg(h) { await q('DELETE FROM watten_geraete WHERE schluessel = $1', [h]); },
    async andereGeraeteWeg(id, h) { await q('DELETE FROM watten_geraete WHERE spieler = $1 AND schluessel <> $2', [id, h]); },
    async schwimmen(ids) { return q(`SELECT id, ${SFELDER.join(', ')} FROM schwimmen_statistik WHERE id = ANY($1)`, [ids]); },
    async stiche(ids) { return q(`SELECT id, ${WFELDER.join(', ')} FROM stiche_statistik WHERE id = ANY($1)`, [ids]); },
    async schafkopf(ids) { return q(`SELECT id, ${KFELDER.join(', ')} FROM schafkopf_statistik WHERE id = ANY($1)`, [ids]); },
    async blackjack(ids) { return (await q(`SELECT id, ${BFELDER.join(', ')} FROM blackjack_statistik WHERE id = ANY($1)`, [ids])).map((e) => { for (const f of BMAX) if (e[f] != null) e[f] = Number(e[f]); return e; }); },
    async save(deltas, rooms, gone, partien, sDeltas, wDeltas, kDeltas, bDeltas) {
      return zusammen(async (c) => {
        // Es wird immer nur dazugezählt. So gehen alte Werte nie verloren, auch wenn das Lesen einmal scheitert.
        for (const d of deltas) {
          await c.query(`INSERT INTO watten_statistik AS s (id, name, ${FIELDS.join(', ')}) VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (id) DO UPDATE SET ${FIELDS.map((f) => `${f} = s.${f} + excluded.${f}`).join(', ')}`, [d.id, d.name, ...FIELDS.map((f) => d[f])]);
        }
        for (const d of sDeltas) {
          await c.query(`INSERT INTO schwimmen_statistik AS s (id, ${SFELDER.join(', ')}) VALUES ($1, ${SFELDER.map((_, i) => `$${i + 2}`).join(', ')})
            ON CONFLICT (id) DO UPDATE SET ${SFELDER.map((f) => `${f} = s.${f} + excluded.${f}`).join(', ')}`, [d.id, ...SFELDER.map((f) => d[f])]);
        }
        for (const d of wDeltas) {
          await c.query(`INSERT INTO stiche_statistik AS s (id, ${WFELDER.join(', ')}) VALUES ($1, ${WFELDER.map((_, i) => `$${i + 2}`).join(', ')})
            ON CONFLICT (id) DO UPDATE SET ${[...WSUMME.map((f) => `${f} = s.${f} + excluded.${f}`), ...WMAX.map((f) => `${f} = GREATEST(s.${f}, excluded.${f})`)].join(', ')}`, [d.id, ...WFELDER.map((f) => d[f])]);
        }
        for (const d of kDeltas) {
          await c.query(`INSERT INTO schafkopf_statistik AS s (id, ${KFELDER.join(', ')}) VALUES ($1, ${KFELDER.map((_, i) => `$${i + 2}`).join(', ')})
            ON CONFLICT (id) DO UPDATE SET ${[...KSUMME.map((f) => `${f} = s.${f} + excluded.${f}`), ...KMAX.map((f) => `${f} = GREATEST(s.${f}, excluded.${f})`)].join(', ')}`, [d.id, ...KFELDER.map((f) => d[f])]);
        }
        for (const d of bDeltas) {
          await c.query(`INSERT INTO blackjack_statistik AS s (id, ${BFELDER.join(', ')}) VALUES ($1, ${BFELDER.map((_, i) => `$${i + 2}`).join(', ')})
            ON CONFLICT (id) DO UPDATE SET ${[...BSUMME.map((f) => `${f} = s.${f} + excluded.${f}`), ...BMAX.map((f) => `${f} = GREATEST(s.${f}, excluded.${f})`)].join(', ')}`, [d.id, ...BFELDER.map((f) => d[f])]);
        }
        for (const r of rooms) await c.query('INSERT INTO watten_partien (code, data) VALUES ($1, $2) ON CONFLICT (code) DO UPDATE SET data = excluded.data, geaendert = now()', [r.code, JSON.stringify(r)]);
        for (const v of partien) await c.query('INSERT INTO watten_verlauf (id, zeit, sieger, punkte, spieler, namen) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING', [v.id, v.zeit, v.sieger, v.punkte, v.spieler, v.namen]);
        if (gone.length) await c.query('DELETE FROM watten_partien WHERE code = ANY($1)', [gone]);
      });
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
const sDeltas = new Map();                   // Schwimmen: noch nicht gespeicherte Zahlen
const wDeltas = new Map();                   // Stich-Ansage-Spiel: noch nicht gespeicherte Zahlen
const kDeltas = new Map();                   // Schafkopf: noch nicht gespeicherte Zahlen
const bDeltas = new Map();                   // Blackjack: noch nicht gespeicherte Zahlen
let partien = [];                            // fertige Partien, die noch in den Verlauf müssen
let timer = null, running = null;

function schedule(ms = SAVE_EVERY) { if (!timer) timer = setTimeout(() => { timer = null; flush(); }, ms); }

/** Schreibt alles Offene. Klappt es nicht, bleibt es vorgemerkt und wird später wiederholt. */
async function flush() {
  if (running) { await running; }
  if (!deltas.size && !dirty.size && !gone.size && !partien.length && !sDeltas.size && !wDeltas.size && !kDeltas.size && !bDeltas.size) return;
  const d = [...deltas.values()], rooms = [...dirty.values()].map((r) => r.toJSON()), g = [...gone], fertig = partien, sd = [...sDeltas.values()], wd = [...wDeltas.values()], kd = [...kDeltas.values()], bd = [...bDeltas.values()];
  const again = [...dirty];
  deltas.clear(); dirty.clear(); gone.clear(); partien = []; sDeltas.clear(); wDeltas.clear(); kDeltas.clear(); bDeltas.clear();
  running = backend.save(d, rooms, g, fertig, sd, wd, kd, bd).then(() => {
    healthy = true;
    for (const x of d) if (cache.has(x.id)) add(cache.get(x.id), x);
  }, (e) => {
    healthy = false;
    console.error('Speichern fehlgeschlagen, neuer Versuch folgt:', e.message);
    for (const x of d) { if (deltas.has(x.id)) add(deltas.get(x.id), x); else deltas.set(x.id, x); }
    for (const x of sd) sDeltas.set(x.id, sAdd(x, sDeltas.get(x.id) || {}));
    for (const x of wd) wDeltas.set(x.id, wAdd(x, wDeltas.get(x.id) || {}));
    for (const x of kd) kDeltas.set(x.id, kAdd(x, kDeltas.get(x.id) || {}));
    for (const x of bd) bDeltas.set(x.id, bAdd(x, bDeltas.get(x.id) || {}));
    partien = [...fertig, ...partien];
    for (const [c, r] of again) if (!dirty.has(c) && !gone.has(c)) dirty.set(c, r);
    for (const c of g) if (!dirty.has(c)) gone.add(c);
    schedule(5000);
  }).finally(() => { running = null; });
  await running;
}

function count(id, name, change) {
  if (!deltas.has(id)) deltas.set(id, { ...empty(name), id });
  add(deltas.get(id), { ...empty(name), ...change });
  schedule();
}

module.exports = {
  /** Konten, siehe konten.js */
  konten: backend,
  trick(id, name) { count(id, name, { stiche: 1 }); },
  /** Eine Partie bis 15 ist aus. Wer verliert, bekommt ein Bummerl. */
  game(id, name, won) { count(id, name, { partien: 1, siege: won ? 1 : 0, bummerl: won ? 0 : 1 }); },
  /** Fertige Partie mit Plätzen: spieler enthält die Kontonummern, bei Gästen und Bots null. */
  verlauf(v) { partien.push(v); schedule(); },
  /** list: [{ id, name }] */
  async stats(list) {
    await flush(); // sonst fehlt, was genau jetzt geschrieben wird
    try { for (const e of await backend.stats(list.map((p) => p.id))) cache.set(e.id, { ...empty(e.name), ...e }); } catch (e) { healthy = false; console.error('Statistik nicht lesbar:', e.message); }
    return list.map(({ id, name }) => { const x = { ...(cache.get(id) || empty(name)), name }; delete x.id; const d = deltas.get(id); return d ? add(x, d) : x; });
  },
  /** Auswertung für einen Spieler: letzte Partien und wie oft er mit wem gewinnt. */
  async auswertung(id) {
    await flush();
    const alle = await backend.verlauf(id), namen = await backend.namen([...new Set(alle.flatMap((v) => v.spieler).filter(Boolean))]);
    const mit = new Map();
    const letzte = alle.map((v) => {
      const ich = v.spieler.indexOf(id), won = ich % 2 === v.sieger, wer = (i) => namen[v.spieler[i]] || v.namen[i];
      const andere = v.namen.map((_, i) => i).filter((i) => i !== ich), partner = andere.find((i) => i % 2 === ich % 2);
      if (partner != null && v.spieler[partner]) {
        const p = mit.get(v.spieler[partner]) || { name: wer(partner), partien: 0, siege: 0 };
        p.partien++; if (won) p.siege++;
        mit.set(v.spieler[partner], p);
      }
      return { zeit: v.zeit, won, punkte: [v.punkte[ich % 2], v.punkte[1 - ich % 2]], mit: partner == null ? null : wer(partner), gegen: andere.filter((i) => i % 2 !== ich % 2).map(wer) };
    });
    return { letzte: letzte.slice(0, 10), partner: [...mit.values()].sort((a, b) => b.siege / b.partien - a.siege / a.partien || b.partien - a.partien) };
  },
  /** Schwimmen: zählt zu den Zahlen eines Kontos dazu, zum Beispiel { partien: 1, siege: 1 }. */
  schwimmen(id, dazu) { sDeltas.set(id, sAdd(sDeltas.get(id) || { id, ...sLeer() }, dazu)); schedule(); },
  /** list: [{ id, name }] */
  async schwimmenStats(list) {
    await flush();
    let da = [];
    try { da = await backend.schwimmen(list.map((p) => p.id)); } catch (e) { healthy = false; console.error('Statistik nicht lesbar:', e.message); }
    return list.map(({ id, name }) => { const x = sAdd(sAdd(sLeer(), da.find((e) => e.id === id) || {}), sDeltas.get(id) || {}); return { name, ...x }; });
  },
  /** Stich-Ansage-Spiel: zum Beispiel { ansagen: 1, treffer: 1, runde: 40 }. */
  stiche(id, dazu) { wDeltas.set(id, wAdd(wDeltas.get(id) || { id, ...wLeer() }, dazu)); schedule(); },
  /** list: [{ id, name }] */
  async sticheStats(list) {
    await flush();
    let da = [];
    try { da = await backend.stiche(list.map((p) => p.id)); } catch (e) { healthy = false; console.error('Statistik nicht lesbar:', e.message); }
    return list.map(({ id, name }) => ({ name, ...wAdd(wAdd(wLeer(), da.find((e) => e.id === id) || {}), wDeltas.get(id) || {}) }));
  },
  /** Schafkopf: zum Beispiel { spiele: 1, siege: 1, punkte: 5, gewinn: 5 }. */
  schafkopf(id, dazu) { kDeltas.set(id, kAdd(kDeltas.get(id) || { id, ...kLeer() }, dazu)); schedule(); },
  /** list: [{ id, name }] */
  async schafkopfStats(list) {
    await flush();
    let da = [];
    try { da = await backend.schafkopf(list.map((p) => p.id)); } catch (e) { healthy = false; console.error('Statistik nicht lesbar:', e.message); }
    return list.map(({ id, name }) => ({ name, ...kAdd(kAdd(kLeer(), da.find((e) => e.id === id) || {}), kDeltas.get(id) || {}) }));
  },
  /** Blackjack: zum Beispiel { haende: 1, gewonnen: 1, runde: 50, abend: 120 }. */
  blackjack(id, dazu) { bDeltas.set(id, bAdd(bDeltas.get(id) || { id, ...bLeer() }, dazu)); schedule(); },
  /** list: [{ id, name }] */
  async blackjackStats(list) {
    await flush();
    let da = [];
    try { da = await backend.blackjack(list.map((p) => p.id)); } catch (e) { healthy = false; console.error('Statistik nicht lesbar:', e.message); }
    return list.map(({ id, name }) => ({ name, ...bAdd(bAdd(bLeer(), da.find((e) => e.id === id) || {}), bDeltas.get(id) || {}) }));
  },
  saveRoom(room) { gone.delete(room.code); dirty.set(room.code, room); schedule(); },
  dropRoom(code) { dirty.delete(code); gone.add(code); schedule(); },
  async loadRoom(code) { if (gone.has(code)) return null; if (running) await running; return backend.loadRoom(code); },
  get durable() { return url ? healthy : !process.env.RENDER; },
  flush,
};
