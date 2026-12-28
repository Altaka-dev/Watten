'use strict';
/* Rechnet jede Lösung auf dem Prüfblatt (20 Situationen für einen Schafkopf-Spieler) mit den Regeln des Programms nach. */
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/schafkopf-regeln');
const { Game } = require('../schafkopf/engine');
const K = (s) => s.split(' '), SAU = { art: 'sauspiel', sau: 'EA' };
const stich = (s, sp) => K(s)[R.gewinner(K(s), sp)];
/** Augen der Spielerseite, Stiche der Spielerseite, Blatt Spieler, Partner, zwei Gegner */
const rechne = (sp, augen, stiche, haende = '', kontra = 1) => { const h = [0, 1, 2, 3].map((i) => (haende.split('|')[i] || '').split(' ').filter(Boolean)); return R.abrechnen({ sp, spieler: 0, partner: sp.sau ? 1 : null, augen: [augen, 0, 120 - augen, 0], stiche: [stiche, 0, 8 - stiche, 0], haende: h, kontra }, R.STANDARD).punkte; };

test('Prüfblatt: alle 20 Lösungen', () => {
  assert.equal(stich('SU HA EU GO', SAU), 'GO', '1');
  assert.equal(stich('EA H7 EX E7', SAU), 'H7', '2');
  assert.equal(stich('G9 GO GK EO', { art: 'wenz' }), 'GK', '3');
  assert.equal(stich('HA SU HX HK', { art: 'wenz' }), 'SU', '4');
  assert.deepEqual(R.erlaubt(K('HO H7 EA'), ['HA'], { art: 'solo', farbe: 'E' }, false), ['H7'], '5');
  assert.deepEqual(R.erlaubt(K('SO SU G8'), ['SK'], SAU, false), K('SO SU G8'), '6');
  assert.deepEqual(R.rufbar(K('EA E7 GO GU SX H9 H8 HK')), ['S'], '7');
  assert.ok(!R.moeglich(K('EO EU GO GU SO SU HA H7'), R.STANDARD).includes('sauspiel'), '8');
  assert.deepEqual(R.erlaubt(K('EA EX E7 HO'), ['E9'], SAU, false), ['EA'], '9');
  assert.deepEqual(R.erlaubt(K('EA EX E7 G7 HO'), [], SAU, false), K('EA G7 HO'), '10');
  assert.deepEqual(R.erlaubt(K('EA EX E8 E7 HO'), [], SAU, false), K('EA EX E8 E7 HO'), '11');
  assert.deepEqual(R.erlaubt(K('EA E7 S7'), ['GK'], SAU, false), K('E7 S7'), '12');
  assert.deepEqual(rechne(SAU, 60, 4), [-1, -1, 1, 1], '13');
  assert.deepEqual([rechne(SAU, 90, 6), rechne(SAU, 91, 6), rechne(SAU, 30, 2)], [[1, 1, -1, -1], [2, 2, -2, -2], [-2, -2, 2, 2]], '14');
  assert.deepEqual(rechne(SAU, 75, 5, 'EO HO|GO EA'), [4, 4, -4, -4], '15');
  assert.deepEqual(rechne({ art: 'wenz' }, 50, 4, 'HU||EU|GU'), [-21, 7, 7, 7], '16');
  assert.deepEqual(rechne({ art: 'solo', farbe: 'S' }, 95, 6, 'EO GO HO SO', 2), [60, -20, -20, -20], '17');
  assert.deepEqual(rechne({ art: 'wenztout' }, 120, 8, 'EU GU HU'), [48, -16, -16, -16], '18');
  const g = new Game({ geber: 3, haende: ['EO GO E7 G7 S7 H9 HA EA', 'HO SO G8 S8 S9 E8 GA SA', 'EU GU E9 H7 GX GK SX SK', 'HU SU H8 HX HK EX EK G9'].map(K) });
  g.act(0, { type: 'spiele' }); g.act(1, { type: 'hoeher', art: 'wenz' }); g.act(0, { type: 'halten' }); g.act(1, { type: 'hoeher', art: 'solo' }); g.act(0, { type: 'abgeben' }); g.act(2, { type: 'weiter' }); g.act(3, { type: 'weiter' });
  assert.equal(g.turn, 1, '19'); assert.deepEqual(g.view(1).wahl, ['solo', 'wenztout', 'solotout'], '19');
  assert.deepEqual(R.ramschAbrechnen({ augen: [45, 45, 30, 0], stiche: [3, 4, 1, 0], stichkarten: [[], [], [], []] }).punkte, [2, -6, 2, 2], '20');
});
