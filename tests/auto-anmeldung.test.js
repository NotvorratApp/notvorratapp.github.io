// Prüft die Schutzregeln der Anmeldung beim Antippen: Blackout, Eingaben, Abbruch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PAUSE_ABBRUCH, PAUSE_OHNE_NETZ, erzeugeAutoAnmeldung } from '../js/sync/auto-anmeldung.js';

function aufbau(anders = () => ({})) {
  const z = { zeit: 1000, darf: true, netz: true, gilt: true, fenster: 0, geprueft: 0, fehler: null };
  const auto = erzeugeAutoAnmeldung({
    darf: () => z.darf,
    internetDa: async () => { z.geprueft += 1; return z.netz; },
    vorbereiten: async () => {},
    tippenGilt: () => z.gilt,
    anmelden: async () => { z.fenster += 1; if (z.fehler) throw z.fehler; },
    jetzt: () => z.zeit,
    ...anders(z),
  });
  return { z, auto };
}

test('Antippen meldet an, doppeltes Antippen öffnet nur ein Fenster', async () => {
  const { z, auto } = aufbau();
  assert.deepEqual(await Promise.all([auto.beiAntippen(), auto.beiAntippen()]), [true, false]);
  assert.equal(z.fenster, 1);
});

test('Blackout: WLAN ohne Internet öffnet kein Fenster, später klappt es wieder', async () => {
  const { z, auto } = aufbau();
  z.netz = false;
  assert.equal(await auto.beiAntippen(), false);
  await auto.beiAntippen();
  assert.equal(z.geprueft, 1, 'nicht bei jedem Antippen neu prüfen');
  assert.equal(z.fenster, 0);
  z.netz = true;
  z.zeit += PAUSE_OHNE_NETZ;
  assert.equal(await auto.beiAntippen(), true);
});

test('lässt sich das Google-Skript nicht laden, öffnet sich kein Fenster', async () => {
  const { z, auto } = aufbau(() => ({ vorbereiten: async () => { throw new Error('nicht ladbar'); } }));
  assert.equal(await auto.beiAntippen(), false);
  assert.equal(z.fenster, 0);
});

test('Formular: auch wenn es erst während der Prüfung aufgeht, kommt kein Fenster', async () => {
  const { z, auto } = aufbau((s) => ({ vorbereiten: async () => { s.darf = false; } }));
  assert.equal(await auto.beiAntippen(), false);
  assert.equal(z.fenster, 0);
});

test('Antippen zu lange her: kein Fenster, das nächste Antippen zählt', async () => {
  const { z, auto } = aufbau();
  z.gilt = false;
  assert.equal(await auto.beiAntippen(), false);
  assert.equal(z.fenster, 0);
  z.gilt = true;
  assert.equal(await auto.beiAntippen(), true);
});

test('Abbruch: das Fenster kommt nicht sofort wieder', async () => {
  const { z, auto } = aufbau();
  z.fehler = new Error('abgebrochen');
  assert.equal(await auto.beiAntippen(), false);
  z.fehler = null;
  z.zeit += PAUSE_ABBRUCH - 1;
  assert.equal(await auto.beiAntippen(), false);
  assert.equal(z.fenster, 1);
  z.zeit += 1;
  assert.equal(await auto.beiAntippen(), true);
});
