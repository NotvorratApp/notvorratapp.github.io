// Vorratstabelle: gruppieren, zusammenfassen, filtern, sortieren. Alle Bestände sind erfunden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startStand } from '../js/startdaten.js';
import { erzeugeVorratsliste, packungssumme } from '../js/vorratsliste.js';

const HEUTE = '2027-03-01';
const start = startStand();
const [kueche, raum, garage] = start.lagerorte.map((o) => o.id);
const id = (name) => start.bedarf.find((b) => b.name === name).id;
const [WASSER, GEMUESE, SCHMERZ, KERZEN] = ['Trinkwasser', 'Gemüse, Hülsenfrüchte, Pilze', 'Schmerz- und fiebersenkende Mittel', 'Kerzen'].map(id);
let nr = 0;
const p = (bedarfId, bezeichnung, felder = {}) => ({
  id: `p${++nr}`, bedarfId, bezeichnung, anzahl: 1, inhalt: 1, datum: null, datumsart: felder.datum ? 'mhd' : 'ohne', gutBis: null, lagerortId: null, gekauftAm: null,
  packungsinhalt: null, staerke: '', reichtTage: null, notiz: '', zuletztGeprueftAm: null, erstelltAm: 'x', geloeschtAm: null, ...felder,
});
const liste = (posten, wahl = {}) => erzeugeVorratsliste({ ...start, haushalt: start.haushalt[0], posten }, { sortierung: { spalte: 'was', ab: false }, ...wahl }, HEUTE);
const kurz = (gruppen) => gruppen.map((g) => [g.name, g.zeilen.map((z) => z.name)]);

test('gleichartige Posten stehen in einer Zeile mit Summe, die Posten bleiben einzeln', () => {
  const [g] = liste([p(GEMUESE, 'Linsen', { anzahl: 2, inhalt: 0.4, datum: '2028-01-31', lagerortId: kueche }), p(GEMUESE, 'linsen ', { anzahl: 1, inhalt: 0.8, datum: '2028-01-31', lagerortId: kueche })]);
  assert.equal(g.zeilen.length, 1);
  assert.equal(g.zeilen[0].menge, 1.6);
  assert.equal(g.zeilen[0].posten.length, 2);
});

test('anderes Datum, anderer Ort oder andere Wirkstärke bleibt getrennt', () => {
  const basis = { datum: '2028-01-31', lagerortId: kueche };
  const [g] = liste([p(GEMUESE, 'Linsen', basis), p(GEMUESE, 'Linsen', { ...basis, datum: '2028-02-29' }), p(GEMUESE, 'Linsen', { ...basis, lagerortId: garage }), p(GEMUESE, 'Erbsen', basis)]);
  assert.equal(g.zeilen.length, 4);
  assert.equal(g.orte, 2);
  const [a] = liste([p(SCHMERZ, 'Mittel', { staerke: '200 mg' }), p(SCHMERZ, 'Mittel', { staerke: '400 mg' }),
    p(SCHMERZ, 'Mittel', { staerke: '400 mg', packungsinhalt: { menge: 20, einheit: 'Tabletten' } }), p(SCHMERZ, 'Mittel', { staerke: '400 mg', anzahl: 2, packungsinhalt: { menge: 10, einheit: 'Tabletten' } })]);
  assert.deepEqual(a.zeilen.map((z) => z.posten.length).sort(), [1, 1, 2]);
  assert.deepEqual(packungssumme(a.zeilen.find((z) => z.posten.length === 2).posten), { menge: 40, einheit: 'Tabletten' });
});

test('Gruppe zeigt Gesamtmenge und das Dringendste', () => {
  const [g] = liste([p(WASSER, 'A', { inhalt: 9, datum: '2029-01-01' }), p(WASSER, 'B', { inhalt: 1.5, datum: '2027-03-10' }), p(WASSER, 'C'), p(WASSER, 'weg', { geloeschtAm: 'x' })]);
  assert.deepEqual([g.menge, g.meldung.stufe, g.meldung.datum], [11.5, 'bald', '2027-03-10']);
});

test('Filter und Suche', () => {
  const posten = [p(WASSER, 'Sprudel', { datum: '2027-02-01', lagerortId: garage }), p(WASSER, 'Still', { datum: '2029-01-01', lagerortId: raum }), p(KERZEN, 'Teelichter', { notiz: 'Schublade' }), p(GEMUESE, 'Mais', { datum: '2027-03-20', lagerortId: garage })];
  const mit = (filter, suche = '') => kurz(liste(posten, { filter, suche })).flatMap(([, z]) => z);
  assert.deepEqual(mit({ bereich: 'Wasser' }), ['Sprudel', 'Still']);
  assert.deepEqual(mit({ prioritaet: '3' }), ['Teelichter']);
  assert.deepEqual(mit({ ort: garage }), ['Mais', 'Sprudel']);
  assert.deepEqual(mit({ ort: 'ohne' }), ['Teelichter']);
  assert.deepEqual([mit({ zustand: 'abgelaufen' }), mit({ zustand: 'bald' }), mit({ zustand: 'ohne' })], [['Sprudel'], ['Mais'], ['Teelichter']]);
  assert.deepEqual(mit({ ort: garage, bereich: 'Wasser' }), ['Sprudel']);
  assert.deepEqual([mit({}, 'TRINK'), mit({}, 'schublade'), mit({}, 'garage')], [['Sprudel', 'Still'], ['Teelichter'], ['Mais', 'Sprudel']]);
});

test('Sortieren nach jeder Spalte, in beide Richtungen; ohne Datum immer unten', () => {
  const posten = [p(WASSER, 'Äpfelwasser', { inhalt: 5, datum: '2029-01-01', lagerortId: kueche }), p(WASSER, 'Zitronenwasser', { inhalt: 2, lagerortId: garage }), p(WASSER, 'Birnenwasser', { inhalt: 9, datum: '2028-01-01' }), p(KERZEN, 'Kerzen')];
  const zeilen = (spalte, ab) => kurz(liste(posten, { sortierung: { spalte, ab } })).find(([n]) => n === 'Trinkwasser')[1].map((n) => n[0]).join('');
  assert.deepEqual([zeilen('was', false), zeilen('was', true)], ['ÄBZ', 'ZBÄ']);
  assert.deepEqual([zeilen('menge', false), zeilen('menge', true)], ['ZÄB', 'BÄZ']);
  assert.deepEqual([zeilen('ablauf', false), zeilen('ablauf', true)], ['BÄZ', 'ÄBZ']);
  assert.deepEqual([zeilen('ort', false), zeilen('ort', true)], ['ZÄB', 'ÄZB']);
  const gruppen = (spalte, ab) => kurz(liste(posten, { sortierung: { spalte, ab } })).map(([n]) => n);
  assert.deepEqual([gruppen('prioritaet', false), gruppen('prioritaet', true)], [['Trinkwasser', 'Kerzen'], ['Kerzen', 'Trinkwasser']]);
  assert.deepEqual([gruppen('ablauf', false), gruppen('ablauf', true)], [['Trinkwasser', 'Kerzen'], ['Trinkwasser', 'Kerzen']]);
});
