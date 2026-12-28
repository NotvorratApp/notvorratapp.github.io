import test from 'node:test';
import assert from 'node:assert/strict';
import { erzeugeStartdaten } from '../js/startdaten.js';
import { sollmenge, zaehltMit } from '../js/rechnen.js';
import { formatDatum, formatInhalt, formatMenge, formatPackungsinhalt, parseZahl } from '../js/format.js';
import { DATENMODELL_VERSION, migriereDaten } from '../js/migrationen.js';

const { bedarf, haushalt: [haushalt] } = erzeugeStartdaten();
const von = (name) => bedarf.find((b) => b.name === name);

test('Sollmengen für 4 Personen und 10 Tage entsprechen den Kontrollwerten', () => {
  const kontrolle = {
    Trinkwasser: 80, 'Getreideprodukte, Brot, Kartoffeln': 13.2, 'Gemüse, Hülsenfrüchte, Pilze': 16,
    'Obst, Nüsse': 10, 'Milch, Milchprodukte': 10, 'Eier, Fleisch, Wurst, Fisch': 4.8, 'Fette, Öl': 1.32,
  };
  for (const [name, soll] of Object.entries(kontrolle)) assert.equal(sollmenge(von(name), haushalt), soll, name);
});

test('Sollmengen folgen Personen und Tagen, feste Mengen nicht', () => {
  const klein = { personen: 2, zieltage: 5 };
  assert.equal(sollmenge(von('Trinkwasser'), klein), 20);
  assert.equal(sollmenge(von('Fette, Öl'), klein), 0.33);
  assert.equal(sollmenge(von('Schlafsäcke oder warme Decken'), klein), 4);
});

test('eigenes Soll geht vor, ohne eigenes Soll gilt wieder der Standard', () => {
  const eigen = { ...von('Trinkwasser'), sollEigen: { typ: 'jePersonUndTag', menge: 3 } };
  assert.equal(sollmenge(eigen, haushalt), 120);
  assert.equal(sollmenge({ ...eigen, sollEigen: null }, haushalt), 80);
});

test('„nicht nötig“ und Gelöschtes zählen nicht mit', () => {
  assert.equal(zaehltMit(von('Kerzen')), true);
  assert.equal(zaehltMit({ ...von('Kerzen'), entscheidung: 'nichtNoetig' }), false);
  assert.equal(zaehltMit({ ...von('Kerzen'), geloeschtAm: '2026-12-26' }), false);
});

test('kleine Mengen in g und ml, Packungsinhalt mit Einzahl', () => {
  assert.deepEqual([formatInhalt(0.5, 'kg'), formatInhalt(0.033, 'l'), formatInhalt(1.5, 'l'), formatInhalt(1, 'Stück')], ['500 g', '33 ml', '1,5 l', '1 Stück']);
  assert.deepEqual([formatPackungsinhalt({ menge: 20, einheit: 'Tabletten' }), formatPackungsinhalt({ menge: 1, einheit: 'Tabletten' }), formatPackungsinhalt({ menge: 100, einheit: 'ml' })], ['20 Tabletten', '1 Tablette', '100 ml']);
});

test('deutsche Zahlen, Mengen und Datum', () => {
  assert.equal(formatMenge(13.2, 'kg'), '13,2 kg');
  assert.equal(formatMenge(1, 'Packung'), '1 Packung');
  assert.equal(formatMenge(2, 'Packung'), '2 Packungen');
  assert.equal(formatDatum('2026-12-26T10:00:00.000Z'), '26.12.2026');
  assert.equal(parseZahl('0,33'), 0.33);
  assert.equal(parseZahl('0.033'), 0.033);
  assert.equal(parseZahl('1.500'), 1500);
  assert.equal(parseZahl('1.234,5'), 1234.5);
  for (const falsch of ['', 'abc', '-1', '0', '1,2,3', '0,0001']) assert.throws(() => parseZahl(falsch), undefined, falsch);
  assert.throws(() => parseZahl('1,5', { ganz: true }), /ganze Zahl/);
});

test('Migrationen: Reihenfolge, Lücken und neuere Daten', () => {
  assert.equal(DATENMODELL_VERSION, 5);
  const alt = { version: 1, x: 1 };
  const schritte = [{ nach: 3, migriere: (d) => ({ ...d, x: d.x * 10 }) }, { nach: 2, migriere: (d) => ({ ...d, x: d.x + 1 }) }];
  assert.deepEqual(migriereDaten(alt, schritte, 3), { daten: { version: 3, x: 20 }, angewendet: [2, 3] });
  assert.equal(alt.version, 1);
  assert.throws(() => migriereDaten(alt, [], 2), /fehlt/);
  assert.throws(() => migriereDaten({ version: 2 }, [], 1), /neueren App-Version/);
});
