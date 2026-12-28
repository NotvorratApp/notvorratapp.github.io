// Prüft den echten Ablauf des Abgleichs mit zwei gedachten Geräten und einem nachgebauten Drive.
// Wichtigste Regel: Keine Änderung verschwindet still. Alle Bestände sind erfunden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMMLUNGEN, gleicherStand } from '../js/daten.js';
import { startStand } from '../js/startdaten.js';
import { Aufgeschoben, erzeugeAblauf } from '../js/sync/ablauf.js';
import { gleichesKonto } from '../js/sync/anmeldung.js';
import { KeineVerbindung, NichtAngemeldet, erzeugeDrive } from '../js/sync/drive.js';
import { anzahlUnterschiede, backupsZumLoeschen } from '../js/sync/zusammenfuehren.js';
import { liesSicherung } from '../js/sicherung.js';
import { erzeugeFakeDrive } from './hilfe/fake-drive.js';

const WASSER = startStand().bedarf[0].id;
let uhr = 0;
const zeit = () => new Date(1.8e12 + (uhr += 1000)).toISOString();

function geraet(wolke, name, antworten = {}) {
  let daten = startStand();
  const meta = new Map();
  const g = {
    name,
    gefragt: [],
    vorErsetzen: null,
    get daten() { return structuredClone(daten); },
    meta,
    setze(d) { daten = structuredClone(d); },
    aendere(sammlung, id, felder) {
      Object.assign(daten[sammlung].find((d) => d.id === id), felder, { geaendertAm: zeit(), geaendertVon: name });
    },
    posten(bezeichnung, felder = {}) {
      const id = `${name}-${uhr += 1}`;
      daten.posten.push({
        id, bedarfId: WASSER, bezeichnung, anzahl: 1, inhalt: 1, datum: null, datumsart: 'ohne', gutBis: null, packungsinhalt: null, staerke: '', reichtTage: null, lagerortId: null, gekauftAm: null,
        notiz: '', zuletztGeprueftAm: null, erstelltAm: zeit(), geaendertAm: zeit(), geaendertVon: name, geloeschtAm: null, ...felder,
      });
      return id;
    },
    loesche(sammlung, id) { daten[sammlung] = daten[sammlung].filter((d) => d.id !== id); },
    hole: (sammlung, id) => daten[sammlung].find((d) => d.id === id),
    namen: () => daten.posten.map((p) => p.bezeichnung).filter((n) => !['Gasgrill', 'Specksteinofen, 8 kW'].includes(n)).sort(),
  };
  const db = {
    leseDatenstand: async () => structuredClone(daten),
    leseMeta: async (k) => structuredClone(meta.get(k)),
    schreibeMeta: async (k, w) => { meta.set(k, structuredClone(w)); },
    ersetzeWennGleich: async (erwartet, neu, m) => {
      if (g.vorErsetzen) { const f = g.vorErsetzen; g.vorErsetzen = null; f(); }
      if (!gleicherStand(daten, erwartet)) return false;
      daten = structuredClone(neu);
      for (const [k, w] of Object.entries(m)) meta.set(k, structuredClone(w));
      return true;
    },
  };
  const neuerAblauf = () => erzeugeAblauf({
    db,
    drive: erzeugeDrive({ holeToken: () => 'test', fetch: wolke.fetch }),
    frage: {
      erstesVerbinden: async () => { g.gefragt.push('erstesVerbinden'); return antworten.erstesVerbinden ?? null; },
      konflikte: async (liste) => {
        g.gefragt.push(...liste.map((k) => ({ lokal: k.lokal, fern: k.fern })));
        return antworten.konflikt ? new Map(liste.map((k) => [k.id, antworten.konflikt])) : null;
      },
    },
  });
  let ablauf = neuerAblauf();
  g.gleicheAb = () => ablauf.gleicheAb();
  g.backupFertig = () => ablauf.backupFertig();
  g.neuStarten = () => { ablauf = neuerAblauf(); };
  return g;
}

/** Zwei Geräte, die beide schon einmal abgeglichen haben */
async function zwei(antwortenA, antwortenB) {
  const wolke = erzeugeFakeDrive();
  const a = geraet(wolke, 'Handy 1', antwortenA);
  const b = geraet(wolke, 'Handy 2', antwortenB);
  await a.gleicheAb();
  await b.gleicheAb();
  return { wolke, a, b };
}
const einig = (a, b) => assert.ok(gleicherStand(a.daten, b.daten), 'beide Geräte haben denselben Stand');

test('Änderungen gehen in beide Richtungen, auch Löschen', async () => {
  const { a, b } = await zwei();
  const id = a.posten('Wasser A');
  await a.gleicheAb();
  await b.gleicheAb();
  assert.deepEqual(b.namen(), ['Wasser A']);
  b.loesche('posten', id);
  b.posten('Wasser B');
  await b.gleicheAb();
  await a.gleicheAb();
  assert.deepEqual(a.namen(), ['Wasser B']);
  einig(a, b);
  assert.deepEqual([...a.gefragt, ...b.gefragt], []);
});

test('ohne Änderung wird nichts hochgeladen', async () => {
  const { wolke, a, b } = await zwei();
  const vorher = wolke.daten()[0].fassungen.length;
  await a.gleicheAb();
  await b.gleicheAb();
  assert.equal(wolke.daten()[0].fassungen.length, vorher);
});

test('neues Gerät übernimmt den Drive-Stand ohne Rückfrage', async () => {
  const { wolke, a } = await zwei();
  a.posten('Wasser A');
  a.aendere('haushalt', a.daten.haushalt[0].id, { personen: 5 });
  await a.gleicheAb();
  const c = geraet(wolke, 'PC');
  await c.gleicheAb();
  einig(a, c);
  assert.deepEqual(c.gefragt, []);
});

test('Gerät mit eigenen Daten: zusammenführen, nur Drive oder später', async () => {
  const { wolke, a } = await zwei();
  a.posten('Wasser A');
  await a.gleicheAb();
  const spaeter = geraet(wolke, 'C');
  spaeter.posten('Wasser C');
  await assert.rejects(spaeter.gleicheAb(), Aufgeschoben);
  assert.deepEqual(spaeter.namen(), ['Wasser C']);
  const nurDrive = geraet(wolke, 'D', { erstesVerbinden: 'fern' });
  nurDrive.posten('Probe D');
  await nurDrive.gleicheAb();
  assert.deepEqual(nurDrive.namen(), ['Wasser A']);
  const gesichert = wolke.backups().find((f) => f.name.includes('vor-zusammenfuehren'));
  assert.ok(liesSicherung(gesichert.fassungen[0].inhalt).daten.posten.some((p) => p.bezeichnung === 'Probe D'));
  const beides = geraet(wolke, 'E', { erstesVerbinden: 'zusammen' });
  beides.posten('Wasser E');
  await beides.gleicheAb();
  assert.deepEqual(beides.namen(), ['Wasser A', 'Wasser E']);
});

test('Konflikt: es wird gefragt, beide Fassungen nennen Gerät und Zeit, die Wahl gilt überall', async () => {
  for (const [wahl, anzahl] of [['lokal', 7], ['fern', 5]]) {
    const { wolke, a, b } = await zwei({}, { konflikt: wahl });
    const id = a.posten('Wasser', { anzahl: 6 });
    await a.gleicheAb();
    await b.gleicheAb();
    a.aendere('posten', id, { anzahl: 5 });
    b.aendere('posten', id, { anzahl: 7 });
    await a.gleicheAb();
    await b.gleicheAb();
    assert.equal(b.gefragt.length, 1);
    assert.deepEqual([b.gefragt[0].lokal.geaendertVon, b.gefragt[0].fern.geaendertVon], ['Handy 2', 'Handy 1']);
    assert.ok(b.gefragt[0].fern.geaendertAm);
    await a.gleicheAb();
    assert.equal(a.hole('posten', id).anzahl, anzahl);
    einig(a, b);
    assert.ok(wolke.backups().some((f) => f.name.includes('vor-zusammenfuehren')), 'verworfene Fassung ist gesichert');
  }
});

test('Konflikt „Später“: auf keiner Seite ändert sich etwas', async () => {
  const { wolke, a, b } = await zwei();
  a.aendere('bedarf', WASSER, { notiz: 'A' });
  b.aendere('bedarf', WASSER, { notiz: 'B' });
  await a.gleicheAb();
  const vorher = b.daten;
  const fassungen = wolke.daten()[0].fassungen.length;
  await assert.rejects(b.gleicheAb(), /1 Eintrag wurde auf beiden/);
  assert.ok(gleicherStand(vorher, b.daten));
  assert.equal(wolke.daten()[0].fassungen.length, fassungen);
});

test('gelöscht gegen geändert ist ein Konflikt; gleiche Änderung auf beiden ist keiner', async () => {
  const { a, b } = await zwei({}, { konflikt: 'lokal' });
  const id = a.posten('Wasser');
  await a.gleicheAb();
  await b.gleicheAb();
  a.loesche('posten', id);
  b.aendere('posten', id, { anzahl: 2 });
  a.aendere('bedarf', WASSER, { prioritaet: 2 });
  b.aendere('bedarf', WASSER, { prioritaet: 2 });
  await a.gleicheAb();
  await b.gleicheAb();
  await a.gleicheAb();
  assert.equal(b.gefragt.length, 1);
  assert.equal(b.gefragt[0].fern, null);
  assert.equal(a.hole('posten', id).anzahl, 2);
  einig(a, b);
});

test('ÜBERSCHNEIDUNG: B speichert genau zwischen Prüfung und Hochladen von A, nichts geht verloren', async () => {
  const { wolke, a, b } = await zwei();
  a.posten('Wasser A');
  b.posten('Wasser B');
  wolke.vorDemSchreiben = () => b.gleicheAb();
  await a.gleicheAb();
  assert.deepEqual(a.namen(), ['Wasser A', 'Wasser B']);
  await b.gleicheAb();
  einig(a, b);
});

test('ÜBERSCHNEIDUNG und A bricht danach ab: B bemerkt die verdeckte Fassung selbst', async () => {
  const { wolke, a, b } = await zwei();
  a.posten('Wasser A');
  b.posten('Wasser B');
  b.aendere('bedarf', WASSER, { notiz: 'von B' });
  wolke.vorDemSchreiben = async () => { await b.gleicheAb(); wolke.stoereVersionsverlauf = true; };
  await assert.rejects(a.gleicheAb(), /Fehler \(500/);
  wolke.stoereVersionsverlauf = false;
  // A bleibt aus. Ohne Verlaufsprüfung sähe es für B so aus, als hätte A alles zurückgenommen.
  await b.gleicheAb();
  assert.deepEqual(b.namen(), ['Wasser A', 'Wasser B']);
  assert.equal(b.hole('bedarf', WASSER).notiz, 'von B');
  a.neuStarten();
  await a.gleicheAb();
  einig(a, b);
  assert.deepEqual([...a.gefragt, ...b.gefragt], []);
});

test('ÜBERSCHNEIDUNG, B ist danach weg: A holt die verdeckte Fassung nach einem Neustart nach', async () => {
  const { wolke, a, b } = await zwei();
  a.posten('Wasser A');
  b.posten('Wasser B');
  wolke.vorDemSchreiben = async () => { await b.gleicheAb(); wolke.stoereVersionsverlauf = true; };
  await assert.rejects(a.gleicheAb());
  wolke.stoereVersionsverlauf = false;
  a.neuStarten();
  await a.gleicheAb();
  assert.deepEqual(a.namen(), ['Wasser A', 'Wasser B']);
});

test('ÜBERSCHNEIDUNG beim selben Eintrag: es wird gefragt', async () => {
  const { wolke, a, b } = await zwei({ konflikt: 'fern' });
  a.aendere('bedarf', WASSER, { notiz: 'A' });
  b.aendere('bedarf', WASSER, { notiz: 'B' });
  wolke.vorDemSchreiben = () => b.gleicheAb();
  await a.gleicheAb();
  assert.equal(a.gefragt.length, 1);
  assert.equal(a.hole('bedarf', WASSER).notiz, 'B');
});

test('beide Geräte beginnen gleichzeitig: aus zwei Dateien wird eine', async () => {
  const wolke = erzeugeFakeDrive();
  const a = geraet(wolke, 'Handy 1', { erstesVerbinden: 'zusammen' });
  const b = geraet(wolke, 'Handy 2', { erstesVerbinden: 'zusammen' });
  a.posten('Wasser A');
  b.posten('Wasser B');
  wolke.vorDemSchreiben = () => b.gleicheAb();
  await a.gleicheAb();
  assert.equal(wolke.daten().length, 2);
  await a.gleicheAb();
  await b.gleicheAb();
  await a.gleicheAb();
  assert.equal(wolke.daten().length, 1);
  assert.deepEqual(a.namen(), ['Wasser A', 'Wasser B']);
  einig(a, b);
});

test('Eingabe während des Abgleichs bleibt erhalten', async () => {
  const { a, b } = await zwei();
  a.posten('Wasser A');
  await a.gleicheAb();
  b.vorErsetzen = () => b.posten('gerade getippt');
  await b.gleicheAb();
  assert.deepEqual(b.namen(), ['Wasser A', 'gerade getippt']);
});

test('Bedarf gelöscht, während das andere Gerät dazu etwas erfasst: beides bleibt', async () => {
  for (const endgueltig of [false, true]) {
    const { a, b } = await zwei();
    const neu = { ...a.daten.bedarf[0], id: 'eigen-1', name: 'Eigenes', eigen: true };
    a.setze({ ...a.daten, bedarf: [...a.daten.bedarf, neu] });
    await a.gleicheAb();
    await b.gleicheAb();
    if (endgueltig) a.loesche('bedarf', 'eigen-1');
    else a.aendere('bedarf', 'eigen-1', { geloeschtAm: zeit() });
    b.posten('dazu', { bedarfId: 'eigen-1' });
    await a.gleicheAb();
    await b.gleicheAb();
    await a.gleicheAb();
    assert.equal(a.hole('bedarf', 'eigen-1').geloeschtAm, null);
    einig(a, b);
  }
});

test('beschädigte oder neuere Drive-Daten ändern nichts auf dem Gerät und werden nicht überschrieben', async () => {
  for (const inhalt of ['kaputt', '{}', JSON.stringify({ format: 'vorrat-daten', schreibId: 'x', verlauf: [], daten: { ...startStand(), version: 99 } })]) {
    const { wolke, a } = await zwei();
    a.posten('Wasser A');
    const f = wolke.daten()[0].fassungen;
    f.push({ id: 'fremd', inhalt });
    await assert.rejects(a.gleicheAb(), /nicht lesbar|neueren App-Version/);
    assert.equal(f.at(-1).id, 'fremd');
    assert.deepEqual(a.namen(), ['Wasser A']);
  }
});

test('Datei in Drive gelöscht: der Stand des Geräts bleibt und wird neu angelegt', async () => {
  const { wolke, a, b } = await zwei();
  a.posten('Wasser A');
  await a.gleicheAb();
  wolke.daten()[0].trashed = true;
  await a.gleicheAb();
  await b.gleicheAb();
  assert.deepEqual(b.namen(), ['Wasser A']);
});

test('der Abgleich ist fertig, sobald die Daten in Drive sind; das Backup folgt im Hintergrund', async () => {
  const { wolke, a, b } = await zwei();
  await a.backupFertig();
  await b.backupFertig();
  const vorher = wolke.backups().length;
  let weiter;
  wolke.vorBackup = new Promise((r) => { weiter = r; });
  a.posten('Wasser A');
  await a.gleicheAb(); // darf nicht auf das angehaltene Backup warten
  a.posten('Wasser A2');
  await a.gleicheAb();
  await b.gleicheAb();
  assert.deepEqual(b.namen(), ['Wasser A', 'Wasser A2']);
  assert.equal(wolke.backups().length, vorher);
  weiter();
  await a.backupFertig();
  const neuestes = liesSicherung(wolke.backups().at(-1).fassungen[0].inhalt).daten;
  assert.ok(neuestes.posten.some((p) => p.bezeichnung === 'Wasser A2'), 'der neueste Stand ist gesichert');
});

test('kein Netz und abgelaufene Anmeldung werden erkannt', async () => {
  const { wolke, a } = await zwei();
  wolke.offline = true;
  await assert.rejects(a.gleicheAb(), KeineVerbindung);
  wolke.offline = false;
  wolke.abgelaufen = true;
  await assert.rejects(a.gleicheAb(), NichtAngemeldet);
});

test('Zufallstest: zwei Geräte mit ständigen Überschneidungen und Abbrüchen verlieren keinen Posten', async () => {
  let saat = 7;
  const zufall = () => { saat = (saat * 16807) % 2147483647; return saat / 2147483647; };
  for (let runde = 0; runde < 8; runde++) {
    const { wolke, a, b } = await zwei({ konflikt: 'lokal' }, { konflikt: 'lokal' });
    const erwartet = [];
    for (let i = 0; i < 12; i++) {
      const [ich, du] = zufall() < 0.5 ? [a, b] : [b, a];
      for (const g of [ich, du]) if (zufall() < 0.7) { const n = `${g.name} ${i}`; g.posten(n); erwartet.push(n); }
      if (zufall() < 0.5) wolke.vorDemSchreiben = async () => { await du.gleicheAb().catch(() => {}); if (zufall() < 0.4) wolke.stoereVersionsverlauf = true; };
      await ich.gleicheAb().catch(() => {});
      wolke.stoereVersionsverlauf = false;
      if (zufall() < 0.3) ich.neuStarten();
    }
    wolke.vorDemSchreiben = null;
    for (const g of [a, b, a, b]) await g.gleicheAb();
    assert.deepEqual(a.namen(), erwartet.sort(), `Runde ${runde}`);
    einig(a, b);
  }
});

test('Konto: Gmail-Schreibweisen gelten als gleich, andere Adressen nicht', () => {
  assert.ok(gleichesKonto('Test.Familie@googlemail.com ', 'testfamilie@gmail.com'));
  assert.ok(gleichesKonto('A@example.com', 'a@example.com'));
  assert.ok(!gleichesKonto('a.b@example.com', 'ab@example.com'));
  assert.ok(!gleichesKonto('eins@gmail.com', 'zwei@gmail.com'));
});

test('Backups: die 30 neuesten und je Tag das neueste bleiben', () => {
  const jetzt = new Date('2027-03-31T12:00:00Z');
  const liste = [];
  for (let tag = 0; tag < 40; tag++) for (const std of ['08', '18']) liste.push({ id: `${tag}-${std}`, zeit: new Date(jetzt - tag * 86400000).toISOString().replace(/T\d\d/, `T${std}`) });
  const weg = new Set(backupsZumLoeschen(liste, jetzt).map((x) => x.id));
  assert.equal(liste.length - weg.size, 30 + 16);
  assert.ok(!weg.has('30-18') && weg.has('30-08') && weg.has('31-18') && !weg.has('0-08'));
});

test('Unterschiede zählen nur echte Änderungen', () => {
  const d = startStand();
  d.bedarf[0].geaendertAm = zeit();
  assert.equal(anzahlUnterschiede(startStand(), d), 0);
  d.bedarf[0].notiz = 'neu';
  assert.equal(anzahlUnterschiede(startStand(), d), 1);
  assert.equal(SAMMLUNGEN.length, 4);
});
