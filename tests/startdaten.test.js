import test from 'node:test';
import assert from 'node:assert/strict';
import { BEREICHE, SICHERHEITSHINWEISE, erzeugeStartdaten } from '../js/startdaten.js';
import { EINHEITEN } from '../js/format.js';

const daten = erzeugeStartdaten();

test('alle Felder sind gültig, IDs eindeutig und bei jedem Aufruf gleich', () => {
  for (const b of daten.bedarf) {
    assert.ok(BEREICHE.includes(b.bereich), b.name);
    assert.ok(EINHEITEN.includes(b.einheit), b.name);
    assert.ok([1, 2, 3].includes(b.prioritaet), b.name);
    assert.ok(['BBK', 'BLE', 'Vorschlag', 'Schätzung'].includes(b.quelle), b.name);
    assert.equal(b.art === 'geraet', Boolean(b.pruefaufgabe && b.pruefintervallMonate), b.name);
  }
  const alle = Object.values(daten).flat();
  assert.equal(new Set(alle.map((d) => d.id)).size, alle.length);
  for (const d of alle) {
    assert.match(d.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.ok(d.erstelltAm && d.geaendertAm && d.geloeschtAm === null);
  }
  assert.deepEqual(erzeugeStartdaten(), daten);
});

test('Umfang der Startliste und Sicherheitshinweise', () => {
  assert.equal(daten.bedarf.length, 82);
  assert.equal(daten.klaerpunkte.length, 4);
  assert.equal(SICHERHEITSHINWEISE.length, 4);
  assert.match(SICHERHEITSHINWEISE.join(' '), /nur im Freien.*Gasflaschen nie.*CO-Melder.*112/s);
});
