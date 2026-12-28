// Rechenlogik zu Posten: Ampel, Bestand, Fehlmenge, Reichweite, FEFO. Alle Bestände sind erfunden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { erzeugeStartdaten } from '../js/startdaten.js';
import {
  NACH_ABLAUF, ampel, bedarfsStand, bestand, fehlmenge, istAbgelaufen, luecken, naechsterOffener, nachEntnahme, nachFefo, plusMonate,
  postenMeldungen, reichweite, reichweiten, tageAbdeckung, tageBis,
} from '../js/rechnen.js';
import { heuteIso, parseDatum } from '../js/format.js';

const HEUTE = '2027-03-01';
const { bedarf, haushalt: [haushalt] } = erzeugeStartdaten();
const v = haushalt.vorwarnung;
const von = (name) => bedarf.find((b) => b.name === name);
const wasser = von('Trinkwasser');
let nr = 0;
const posten = (b, felder = {}) => ({
  id: `p${++nr}`, bedarfId: b.id, bezeichnung: 'Test', anzahl: 1, inhalt: 1, datum: null, datumsart: 'ohne', gutBis: null, packungsinhalt: null, staerke: '', reichtTage: null,
  gekauftAm: null, zuletztGeprueftAm: null, erstelltAm: '2027-01-01T00:00:00.000Z', geloeschtAm: null, ...felder,
});
const mitMhd = (datum, felder) => posten(wasser, { datumsart: 'mhd', datum, ...felder });

test('Datum: Tage und Monate rechnen', () => {
  assert.equal(tageBis('2027-03-31', HEUTE), 30);
  assert.equal(tageBis('2027-02-28', HEUTE), -1);
  assert.equal(plusMonate('2027-01-31', 1), '2027-02-28');
  assert.equal(plusMonate('2027-12-15', 3), '2028-03-15');
  assert.equal(heuteIso(new Date(2027, 0, 5, 0, 30)), '2027-01-05');
});

test('Datum eintippen: Monat/Jahr gilt bis zum Monatsletzten', () => {
  for (const [text, iso] of [
    ['31.12.2027', '2027-12-31'], ['1.2.27', '2027-02-01'], ['02.2028', '2028-02-29'], ['12/27', '2027-12-31'],
    ['31122027', '2027-12-31'], ['122027', '2027-12-31'], ['311227', '2027-12-31'], ['102027', '2027-10-31'], ['', null],
  ]) assert.equal(parseDatum(text), iso, text);
  for (const falsch of ['31.02.2027', '13.2027', '00.2027', 'abc', '2027', '1.1.1999', '05.12', '1.2.3.2027', '12345']) assert.throws(() => parseDatum(falsch), undefined, falsch);
  assert.throws(() => parseDatum('02.03.2027', { max: HEUTE }), /Zukunft/);
});

test('Ampel: Grenzen bei heute, 30 und 90 Tagen', () => {
  const stufe = (datum) => ampel(mitMhd(datum), wasser, v, HEUTE).stufe;
  assert.equal(stufe('2027-02-28'), 'abgelaufen');
  assert.equal(stufe('2027-03-01'), 'bald'); // am Tag selbst noch gut
  assert.equal(stufe('2027-03-31'), 'bald');
  assert.equal(stufe('2027-04-01'), 'demnaechst');
  assert.equal(stufe('2027-05-30'), 'demnaechst');
  assert.equal(stufe('2027-05-31'), 'gut');
  assert.equal(stufe(null), 'ohne');
  assert.equal(ampel(mitMhd('2027-03-11'), wasser, { ...v, baldTage: 5 }, HEUTE).stufe, 'demnaechst');
});

test('Geräte: Prüfung nie, fällig, überfällig; Austauschdatum zählt zusätzlich', () => {
  const grill = von('Gasgrill'); // alle 12 Monate
  const stufe = (zuletztGeprueftAm) => ampel(posten(grill, { zuletztGeprueftAm }), grill, v, HEUTE).stufe;
  assert.equal(stufe(null), 'bald');
  assert.equal(stufe('2026-02-28'), 'abgelaufen');
  assert.equal(stufe('2026-03-31'), 'bald');
  assert.equal(stufe('2026-06-01'), 'gut');
  const melder = von('Kohlenmonoxid-Melder, batteriebetrieben');
  const alt = posten(melder, { datum: '2027-02-01', datumsart: 'verfall', zuletztGeprueftAm: HEUTE });
  assert.deepEqual(postenMeldungen(alt, melder, v, HEUTE).map((m) => [m.was, m.stufe]), [['datum', 'abgelaufen'], ['pruefung', 'gut']]);
  // Monatliche Prüfung: erst 7 Tage vorher „bald“ (fällig am 01.04.2027)
  const monatlich = (heute) => ampel(posten(melder, { zuletztGeprueftAm: HEUTE }), melder, v, heute).stufe;
  assert.deepEqual(['2027-03-24', '2027-03-25', '2027-04-01', '2027-04-02'].map(monatlich), ['gut', 'bald', 'bald', 'abgelaufen']);
  // Überfällige Prüfung: Gerät zählt weiter als vorhanden
  assert.equal(bestand(grill, [posten(grill, { zuletztGeprueftAm: '2020-01-01' })], HEUTE).vorhanden, 1);
});

test('nach Ablauf: MHD prüfen, Verbrauchsdatum entsorgen, Arznei ersetzen', () => {
  assert.deepEqual(NACH_ABLAUF, { mhd: 'prüfen', verbrauch: 'entsorgen', verfall: 'ersetzen' });
});

test('Bestand: Abgelaufenes zählt nicht, wird aber getrennt ausgewiesen', () => {
  const liste = [
    mitMhd('2027-12-31', { anzahl: 6, inhalt: 1.5 }), mitMhd('2027-01-31', { anzahl: 2 }),
    posten(wasser, { datumsart: 'verbrauch', datum: '2027-02-01', anzahl: 3 }), posten(wasser, { geloeschtAm: 'x', anzahl: 99 }), posten(von('Salz'), { anzahl: 5 }),
  ];
  assert.deepEqual(bestand(wasser, liste, HEUTE), { vorhanden: 9, ueberMhd: 2, abgelaufen: 3 });
});

test('„geprüft, noch gut“ zählt bis zum neuen Datum, aber nur beim MHD', () => {
  const p = { datum: '2027-01-31', gutBis: '2027-06-01' };
  assert.equal(istAbgelaufen(posten(wasser, { ...p, datumsart: 'mhd' }), HEUTE), false);
  assert.equal(istAbgelaufen(posten(wasser, { ...p, datumsart: 'mhd' }), '2027-06-02'), true);
  assert.equal(istAbgelaufen(posten(wasser, { ...p, datumsart: 'verbrauch' }), HEUTE), true);
  assert.equal(istAbgelaufen(posten(wasser, { ...p, datumsart: 'verfall' }), HEUTE), true);
});

test('Fehlmenge: nie negativ, nicht bei „nicht nötig“, ohne Rechenreste', () => {
  const fett = von('Fette, Öl');
  assert.equal(fehlmenge(wasser, [mitMhd('2028-01-01', { anzahl: 48 })], haushalt, HEUTE), 32);
  assert.equal(fehlmenge(wasser, [mitMhd('2028-01-01', { anzahl: 100 })], haushalt, HEUTE), 0);
  assert.equal(fehlmenge(fett, [posten(fett, { inhalt: 0.1, anzahl: 3 })], haushalt, HEUTE), 1.02);
  assert.equal(fehlmenge({ ...wasser, entscheidung: 'nichtNoetig' }, [], haushalt, HEUTE), 0);
});

test('Dauermedikamente: „reicht für … Tage“ zählt gegen die Zieltage', () => {
  const dauer = { ...von('Persönliche Dauermedikamente'), entscheidung: 'gewollt' };
  const p = (reichtTage, felder) => posten(dauer, { reichtTage, ...felder });
  const stand = (...liste) => [bedarfsStand(dauer, liste, haushalt, HEUTE), tageAbdeckung(dauer, liste, HEUTE)];
  assert.deepEqual(stand(), ['fehlt', null]);
  assert.deepEqual(stand(p(6)), ['teilweise', 6]);
  assert.deepEqual(stand(p(6), p(4)), ['vorhanden', 10]);
  assert.deepEqual(stand(p(null)), ['vorhanden', null]); // ohne Angabe: reicht für alle Zieltage
  assert.deepEqual(stand(p(30, { datum: '2027-01-01', datumsart: 'verfall' })), ['fehlt', null]);
});

test('Lücken: nach Priorität, Vorhandenes fehlt nicht', () => {
  const { posten: start } = erzeugeStartdaten();
  const liste = luecken(bedarf, start, haushalt, HEUTE);
  assert.equal(liste.length, 80);
  assert.equal(liste[0].bedarf.name, 'Trinkwasser');
  assert.deepEqual(liste.map((l) => l.bedarf.prioritaet), liste.map((l) => l.bedarf.prioritaet).sort());
});

test('Reichweite: 48 l Wasser reichen 6,0 Tage, sonst wird abgerundet', () => {
  const tage = (l) => reichweite(wasser, [mitMhd('2028-01-01', { inhalt: l })], haushalt, HEUTE);
  assert.equal(tage(48), 6);
  assert.equal(tage(47.9), 5.9);
  assert.equal(tage(80), 10);
  const getreide = von('Getreideprodukte, Brot, Kartoffeln');
  assert.equal(reichweite(getreide, [posten(getreide, { inhalt: 13.2 })], haushalt, HEUTE), 10);
});

test('schwächste Lebensmittelgruppe: ohne „nicht nötig“ und eigene Einträge', () => {
  const lebensmittel = bedarf.filter((b) => b.bereich === 'Lebensmittel' && b.sollStandard.typ === 'jePersonUndTag');
  assert.equal(lebensmittel.length, 6);
  const liste = lebensmittel.map((b) => posten(b, { inhalt: b.name === 'Obst, Nüsse' ? 2 : 20 }));
  const r = reichweiten(bedarf, liste, haushalt, HEUTE);
  assert.equal(r.schwaechste.bedarf.name, 'Obst, Nüsse');
  assert.equal(r.schwaechste.tage, 2);
  assert.equal(r.wasser.tage, 0);
  const anders = bedarf.map((b) => (['Obst, Nüsse', 'Trinkwasser'].includes(b.name) ? { ...b, entscheidung: 'nichtNoetig' } : b));
  anders.push({ ...von('Obst, Nüsse'), id: 'eigen', name: 'Eigenes', eigen: true });
  const r2 = reichweiten(anders, liste, haushalt, HEUTE);
  assert.equal(r2.wasser, null);
  assert.equal(r2.schwaechste.bedarf.name, 'Gemüse, Hülsenfrüchte, Pilze'); // 20 kg ÷ 1,6 kg = 12,5 Tage
});

test('Bestandsaufnahme: Stand eines Eintrags', () => {
  const stand = (entscheidung, liter) => bedarfsStand({ ...wasser, entscheidung }, liter ? [mitMhd('2028-01-01', { inhalt: liter })] : [], haushalt, HEUTE);
  assert.deepEqual([stand('gewollt', 80), stand('gewollt', 79), stand('gewollt', 0)], ['vorhanden', 'teilweise', 'fehlt']);
  assert.deepEqual([stand('offen', 0), stand('offen', 80), stand('nichtNoetig', 80)], ['offen', 'offen', 'nichtNoetig']);
  // Abgelaufenes zählt nicht als vorhanden
  assert.equal(bedarfsStand({ ...wasser, entscheidung: 'gewollt' }, [mitMhd('2027-01-01', { inhalt: 80 })], haushalt, HEUTE), 'fehlt');
});

test('Bestandsaufnahme: nächster offener Eintrag, am Ende wieder von vorn', () => {
  const liste = ['offen', 'gewollt', 'offen', 'nichtNoetig'].map((entscheidung, id) => ({ id, entscheidung }));
  assert.deepEqual([-1, 0, 2, 3].map((i) => naechsterOffener(liste, i).id), [0, 2, 0, 0]);
  assert.equal(naechsterOffener([liste[1]], 0), undefined);
});

test('FEFO: Ablauf vor Kaufdatum, ohne Datum zuletzt', () => {
  const a = mitMhd('2027-05-01', { gekauftAm: '2027-02-01' });
  const b = mitMhd('2027-05-01', { gekauftAm: '2027-01-01' });
  const c = mitMhd('2027-04-01');
  const d = posten(wasser, { gekauftAm: '2020-01-01' });
  assert.deepEqual([d, a, b, c].sort(nachFefo), [c, b, a, d]);
});

test('Entnahme: Rest bleibt, letzte Packung geht in den Papierkorb', () => {
  const p = posten(wasser, { anzahl: 3 });
  assert.deepEqual(nachEntnahme(p, 2, 'jetzt'), { anzahl: 1 });
  assert.deepEqual(nachEntnahme(p, 3, 'jetzt'), { geloeschtAm: 'jetzt' });
  assert.throws(() => nachEntnahme(p, 4, 'jetzt'), /nur 3/);
});
