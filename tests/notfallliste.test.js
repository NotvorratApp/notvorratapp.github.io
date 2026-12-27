// Inhalt der Notfallliste und Erinnerung nach dem Druck. Alle Bestände sind erfunden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOTRUFNUMMERN, erzeugeNotfallliste, schritteNachDruck } from '../js/notfallliste.js';
import { ampel, luecken } from '../js/rechnen.js';
import { BARGELD_ID, NOTFALLLISTE_ID, NOTFALLLISTE_POSTEN_ID, startStand } from '../js/startdaten.js';

const HEUTE = '2027-03-01';
const stand = () => { const d = startStand(); return { ...d, haushalt: d.haushalt[0] }; };
const id = (d, name) => d.bedarf.find((b) => b.name === name).id;
const posten = (bedarfId, bezeichnung, felder = {}) => ({
  id: `p-${bezeichnung}`, bedarfId, bezeichnung, anzahl: 1, inhalt: 1, datum: null, datumsart: 'ohne', gutBis: null, lagerortId: null, gekauftAm: null,
  notiz: 'privat', zuletztGeprueftAm: null, erstelltAm: 'x', geloeschtAm: null, ...felder,
});
/** Führt Speicherschritte wie die Datenbank aus */
function fuehreAus(d, schritte) {
  for (const { sammlung, neu, id: i, felder } of schritte) {
    if (neu) { assert.ok(!d[sammlung].some((x) => x.id === neu.id)); d[sammlung].push({ geloeschtAm: null, ...neu }); }
    else Object.assign(d[sammlung].find((x) => x.id === i), felder);
  }
}

test('Bestand nach Lagerort in eingestellter Reihenfolge, zuerst Ablaufendes oben', () => {
  const d = stand();
  const [kueche, , garage] = d.lagerorte.map((o) => o.id);
  const wasser = id(d, 'Trinkwasser');
  d.posten = [
    posten(wasser, 'spät', { lagerortId: garage, datum: '2030-01-01', datumsart: 'mhd' }),
    posten(wasser, 'früh', { lagerortId: garage, datum: '2027-04-01', datumsart: 'mhd' }),
    posten(id(d, 'Salz'), 'Salz', { lagerortId: kueche }), posten(id(d, 'Kerzen'), 'Kerzen', { lagerortId: 'gelöschter Ort' }),
    posten(wasser, 'im Papierkorb', { lagerortId: kueche, geloeschtAm: 'x' }),
  ];
  assert.deepEqual(erzeugeNotfallliste(d, HEUTE).gruppen.map((g) => [g.ort, g.zeilen.map((z) => z.posten.bezeichnung)]),
    [['Küche', ['Salz']], ['Garage', ['früh', 'spät']], ['Ohne Lagerort', ['Kerzen']]]);
});

test('Abgelaufenes bleibt mit der richtigen Aufforderung auf dem Blatt', () => {
  const d = stand();
  const alt = { datum: '2027-02-01' };
  d.posten = [
    posten(id(d, 'Trinkwasser'), 'mhd', { ...alt, datumsart: 'mhd' }), posten(id(d, 'Trinkwasser'), 'geprüft', { ...alt, datumsart: 'mhd', gutBis: '2027-06-01' }),
    posten(id(d, 'Milch, Milchprodukte'), 'verbrauch', { ...alt, datumsart: 'verbrauch' }), posten(id(d, 'Elektrolyte'), 'verfall', { ...alt, datumsart: 'verfall' }),
    posten(id(d, 'Gasgrill'), 'grill', { zuletztGeprueftAm: '2025-01-01' }),
  ];
  const zeilen = Object.fromEntries(erzeugeNotfallliste(d, HEUTE).gruppen.flatMap((g) => g.zeilen).map((z) => [z.posten.bezeichnung, z]));
  assert.deepEqual(['mhd', 'geprüft', 'verbrauch', 'verfall'].map((n) => zeilen[n].nachAblauf), ['prüfen', null, 'entsorgen', 'ersetzen']);
  assert.equal(zeilen.geprüft.datum, '2027-06-01');
  assert.equal(zeilen.grill.pruefungUeberfaellig, true);
});

test('Bargeld und die Liste selbst stehen nicht auf dem Blatt', () => {
  const d = stand();
  d.posten = [posten(BARGELD_ID, 'Bargeld'), posten(NOTFALLLISTE_ID, 'Liste')];
  assert.deepEqual(erzeugeNotfallliste(d, HEUTE).gruppen, []);
  assert.deepEqual(NOTRUFNUMMERN.map(([, n]) => n), ['112', '110', '116 117']);
});

test('nach dem Druck: vorhanden, Erinnerung nach 6 Monaten, erneuter Druck setzt sie zurück', () => {
  const d = stand();
  const b = d.bedarf.find((x) => x.id === NOTFALLLISTE_ID);
  const fehlt = () => luecken(d.bedarf, d.posten, d.haushalt, HEUTE).some((l) => l.bedarf.id === NOTFALLLISTE_ID);
  assert.ok(fehlt());
  fuehreAus(d, schritteNachDruck(d, HEUTE, NOTFALLLISTE_POSTEN_ID));
  assert.ok(!fehlt());
  assert.equal(b.entscheidung, 'gewollt');
  const p = d.posten.find((x) => x.id === NOTFALLLISTE_POSTEN_ID);
  const stufe = (heute) => ampel(p, b, d.haushalt.vorwarnung, heute).stufe;
  assert.deepEqual(['2027-07-01', '2027-08-15', '2027-09-01', '2027-09-02'].map(stufe), ['gut', 'bald', 'bald', 'abgelaufen']);
  fuehreAus(d, schritteNachDruck(d, '2027-09-02', NOTFALLLISTE_POSTEN_ID));
  assert.equal(stufe('2027-09-02'), 'gut');
  p.geloeschtAm = 'x'; // aus dem Papierkorb zurückholen statt doppelt anlegen
  fuehreAus(d, schritteNachDruck(d, '2027-10-01', NOTFALLLISTE_POSTEN_ID));
  assert.equal(p.geloeschtAm, null);
  assert.equal(d.posten.filter((x) => x.bedarfId === NOTFALLLISTE_ID).length, 1);
});
