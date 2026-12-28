import test from 'node:test';
import assert from 'node:assert/strict';
import { erzeugeStartdaten } from '../js/startdaten.js';
import { DATENMODELL_VERSION, migriereDaten } from '../js/migrationen.js';
import { erzeugeSicherung, liesSicherung, vergleicheStaende } from '../js/sicherung.js';

const stand = () => ({ version: DATENMODELL_VERSION, ...erzeugeStartdaten() });
/** Datenstand, wie ihn Etappe 1 gespeichert hat */
function standV1() {
  const d = { ...stand(), version: 1 };
  for (const p of d.posten) for (const f of ['gutBis', 'packungsinhalt', 'staerke', 'reichtTage']) delete p[f];
  for (const b of d.bedarf) delete b.eigen;
  for (const liste of Object.values(d)) if (Array.isArray(liste)) for (const x of liste) delete x.geaendertVon;
  d.klaerpunkte = [{ id: 'k1', frage: 'Frage?', hinweis: '', ergebnis: 'Antwort', erledigtAm: '2026-12-27', reihenfolge: 1, erstelltAm: 'x', geaendertAm: 'x', geloeschtAm: null }];
  d.bedarf.find((b) => b.name.startsWith('Specksteinofen')).hinweis = 'Siehe „Zu klären“ in der Übersicht';
  d.bedarf.find((b) => b.name.startsWith('Powerstation')).hinweis = 'Für Licht, Handys, Radio. Vor dem Kauf „Zu klären“ Punkt 3 lesen';
  return d;
}

test('Umstieg von Etappe 1: eigene Änderungen bleiben, neue Felder kommen dazu', () => {
  const alt = standV1();
  Object.assign(alt.bedarf[0], { sollEigen: { typ: 'jePersonUndTag', menge: 3 }, notiz: 'Test', prioritaet: 2 });
  alt.haushalt[0].personen = 5;
  const erwartet = stand();
  Object.assign(erwartet.bedarf[0], { sollEigen: { typ: 'jePersonUndTag', menge: 3 }, notiz: 'Test', prioritaet: 2 });
  erwartet.haushalt[0].personen = 5;
  assert.deepEqual(migriereDaten(alt).daten, erwartet);
});

test('Sicherung: hin und zurück ohne Verlust, auch aus Datenmodell 1', () => {
  assert.deepEqual(liesSicherung(erzeugeSicherung(stand(), '2027-01-01T00:00:00.000Z')), { erstelltAm: '2027-01-01T00:00:00.000Z', daten: stand() });
  assert.deepEqual(liesSicherung(erzeugeSicherung(standV1(), 'x')).daten, stand());
});

test('Sicherung: falsche oder beschädigte Dateien werden abgelehnt', () => {
  const mit = (aendere) => { const d = stand(); aendere(d); return erzeugeSicherung(d, 'x'); };
  for (const [text, meldung] of [
    ['kein json', /beschädigt/], ['null', /keine Sicherung/], ['{"format":"anderes"}', /keine Sicherung/],
    [mit((d) => { delete d.posten; }), /unvollständig/], [mit((d) => { d.haushalt = []; }), /unvollständig/],
    [mit((d) => { d.version = 99; }), /neueren App-Version/], [mit((d) => { d.version = 99; delete d.lagerorte; }), /Bitte die App aktualisieren/], [mit((d) => { d.posten[0].bedarfId = 'weg'; }), /beschädigt/],
    [mit((d) => { d.posten[0].anzahl = '1'; }), /beschädigt/], [mit((d) => { d.posten[0].packungsinhalt = { menge: 5, einheit: 'Fässer' }; }), /beschädigt/], [mit((d) => { d.posten[0].datum = '31.12.2027'; }), /beschädigt/],
    [mit((d) => { d.bedarf[1].id = d.bedarf[0].id; }), /beschädigt/], [mit((d) => { d.bedarf[0].sollStandard = null; }), /beschädigt/],
  ]) assert.throws(() => liesSicherung(text), meldung);
});

test('Vergleich zeigt beide Stände', () => {
  const neu = stand();
  neu.posten[0].geloeschtAm = '2027-01-01T00:00:00.000Z';
  const zeilen = vergleicheStaende(stand(), neu, (x) => x.slice(0, 10));
  assert.deepEqual(zeilen.find(([t]) => t === 'Posten im Vorrat'), ['Posten im Vorrat', 2, 1]);
  assert.deepEqual(zeilen.find(([t]) => t === 'Im Papierkorb'), ['Im Papierkorb', 0, 1]);
});
