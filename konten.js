'use strict';
/*
 * Spielerkonten: Name und PIN. Die Statistik hängt an der festen Nummer des Kontos, nicht am Namen.
 * Das Gerät bekommt nach dem Anmelden einen Schlüssel, damit man die PIN dort nicht noch einmal braucht.
 * Gespeichert werden nur Prüfwerte von PIN und Geräteschlüssel, nie die echten.
 */
const crypto = require('crypto');
const { promisify } = require('util');
const Store = require('./store');

const scrypt = promisify(crypto.scrypt);
const VERSUCHE = 5;                                              // so viele falsche PINs, dann ist Pause
const SPERRE = Number(process.env.PIN_SPERRE_MS) || 5 * 60_000;  // verdoppelt sich mit jeder weiteren Sperre
const SPERRE_MAX = 24 * 3600_000;

class KontoError extends Error {}

const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const pruefePin = (pin) => { if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) throw new KontoError('Die PIN muss aus genau vier Ziffern bestehen.'); return pin; };
async function pinWert(pin) {
  const salz = crypto.randomBytes(16);
  return `${salz.toString('hex')}:${(await scrypt(pin, salz, 32)).toString('hex')}`;
}
async function pinStimmt(pin, wert) {
  const [salz, soll] = String(wert).split(':').map((x) => Buffer.from(x || '', 'hex'));
  return soll?.length === 32 && crypto.timingSafeEqual(await scrypt(pin, salz, 32), soll);
}

/* ---------- Schutz vor Durchprobieren ---------- */

const fehler = new Map(); // Konto -> { n, runde, bis }
/** Zählt den Versuch schon vor der Prüfung, damit viele gleichzeitige Versuche nichts bringen. */
function versuch(id) {
  const f = fehler.get(id) || { n: 0, runde: 0, bis: 0 };
  if (f.bis > Date.now()) {
    const min = Math.ceil((f.bis - Date.now()) / 60_000);
    throw new KontoError(`Zu viele falsche PINs. Probier es in ${min === 1 ? 'einer Minute' : `${min} Minuten`} wieder.`);
  }
  f.n++;
  if (f.n >= VERSUCHE) { f.bis = Date.now() + Math.min(SPERRE_MAX, SPERRE * 2 ** f.runde); f.runde++; f.n = 0; }
  fehler.set(id, f);
}

async function neuesGeraet(id) {
  const key = crypto.randomBytes(24).toString('base64url');
  await Store.konten.geraetDazu(hash(key), id);
  return key;
}

module.exports = {
  KontoError,
  /** Gehört dieser Name schon zu einem Konto? */
  async geschuetzt(name) { return !!(await Store.konten.nachName(name)); },
  async nachGeraet(key) { return typeof key === 'string' && key.length < 100 ? Store.konten.nachGeraet(hash(key)) : null; },

  async neu(name, pin) {
    const wert = await pinWert(pruefePin(pin)), id = 'sp-' + crypto.randomBytes(12).toString('hex');
    if (!(await Store.konten.anlegen({ id, name, pin: wert }))) throw new KontoError(`„${name}“ gibt es schon. Bist du das? Dann melde dich mit deiner PIN an.`);
    return { user: { id, name }, key: await neuesGeraet(id) };
  },

  async anmelden(name, pin) {
    pruefePin(pin);
    const u = await Store.konten.nachName(name);
    if (!u) throw new KontoError(`„${name}“ gibt es noch nicht. Prüf die Schreibweise oder leg den Namen neu an.`);
    // Leere PIN: wurde in der Datenbank zurückgesetzt. Dann gilt die nächste eingegebene.
    if (u.pin == null) await Store.konten.setzePin(u.id, await pinWert(pin));
    else {
      versuch(u.id);
      if (!(await pinStimmt(pin, u.pin))) throw new KontoError('Die PIN stimmt nicht.');
      fehler.delete(u.id);
    }
    return { user: { id: u.id, name: u.name }, key: await neuesGeraet(u.id) };
  },

  async umbenennen(user, name) {
    if (!(await Store.konten.umbenennen(user.id, name))) throw new KontoError(`„${name}“ hat schon jemand.`);
    return { ...user, name };
  },

  /** Neue PIN: Alle anderen Geräte müssen sich danach neu anmelden. */
  async neuePin(user, alt, neu, key) {
    pruefePin(neu);
    const u = await Store.konten.nachName(user.name);
    if (!u || u.id !== user.id) throw new KontoError('Melde dich bitte neu an.');
    if (u.pin != null) {
      versuch(u.id);
      if (!(await pinStimmt(String(alt), u.pin))) throw new KontoError('Die alte PIN stimmt nicht.');
      fehler.delete(u.id);
    }
    await Store.konten.setzePin(u.id, await pinWert(neu));
    await Store.konten.andereGeraeteWeg(u.id, hash(key));
  },

  async abmelden(key) { await Store.konten.geraetWeg(hash(key)); },
};
