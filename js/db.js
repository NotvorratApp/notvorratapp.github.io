// Lokale Datenbank im Browser (IndexedDB).
//
// Zwei Versionsnummern, bitte nicht verwechseln:
// 1. DB_STRUKTUR_VERSION: welche „Schubladen“ (Object Stores) es gibt.
// 2. DATENMODELL_VERSION (migrationen.js): wie die Datensätze aufgebaut sind.

import { SAMMLUNGEN, gleicherStand } from './daten.js';
import { geraeteName } from './geraet.js';
import { DATENMODELL_VERSION, migriereDaten } from './migrationen.js';
import { startStand } from './startdaten.js';

const DB_NAME = 'vorrat';
const DB_STRUKTUR_VERSION = 2;

let dbVersprechen = null;

function oeffne() {
  dbVersprechen ??= new Promise((resolve, reject) => {
    const anfrage = indexedDB.open(DB_NAME, DB_STRUKTUR_VERSION);
    anfrage.onupgradeneeded = () => {
      const db = anfrage.result;
      for (const name of SAMMLUNGEN) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
      // Bis Version 1 gab es die Liste „Zu klären“
      if (db.objectStoreNames.contains('klaerpunkte')) db.deleteObjectStore('klaerpunkte');
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'schluessel' });
    };
    anfrage.onsuccess = () => {
      const db = anfrage.result;
      // Ein anderes Fenster mit neuerer App-Version will umbauen: Platz machen
      db.onversionchange = () => { db.close(); dbVersprechen = null; };
      resolve(db);
    };
    anfrage.onerror = () => reject(anfrage.error);
    anfrage.onblocked = () => reject(new Error('Die App ist noch in einem anderen Fenster geöffnet. Bitte dieses schließen und neu laden.'));
  });
  return dbVersprechen;
}

const alsVersprechen = (anfrage) => new Promise((resolve, reject) => {
  anfrage.onsuccess = () => resolve(anfrage.result);
  anfrage.onerror = () => reject(anfrage.error);
});

const abgeschlossen = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error ?? new Error('Speichern abgebrochen.'));
});

// Andere offene Fenster erfahren von Änderungen und zeichnen sich neu
const kanal = typeof window !== 'undefined' && 'BroadcastChannel' in window ? new BroadcastChannel('vorrat-db') : null;
if (kanal) kanal.onmessage = () => window.dispatchEvent(new Event('daten-geaendert'));

/** Nach jeder Änderung durch den Nutzer: andere Fenster und den Abgleich informieren */
function meldeAenderung() {
  kanal?.postMessage('');
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('db-geaendert'));
}

export async function leseMeta(schluessel) {
  const db = await oeffne();
  return (await alsVersprechen(db.transaction('meta').objectStore('meta').get(schluessel)))?.wert;
}

export async function schreibeMeta(schluessel, wert) {
  const db = await oeffne();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ schluessel, wert });
  await abgeschlossen(tx);
}

/**
 * Für den Abgleich: ersetzt alles, aber nur, wenn der gespeicherte Stand noch genau „erwartet“ ist.
 * Hat der Nutzer inzwischen etwas geändert, passiert nichts (Ergebnis false).
 * Daten und Merkzettel des Abgleichs werden zusammen gespeichert oder gar nicht.
 */
export async function ersetzeWennGleich(erwartet, neu, meta) {
  const db = await oeffne();
  const tx = db.transaction([...SAMMLUNGEN, 'meta'], 'readwrite');
  const fertig = abgeschlossen(tx);
  const jetzt = {};
  for (const s of SAMMLUNGEN) jetzt[s] = await alsVersprechen(tx.objectStore(s).getAll());
  const passt = gleicherStand(jetzt, erwartet);
  const anders = passt && !gleicherStand(jetzt, neu);
  if (anders) schreibeAlles(tx, neu);
  if (passt) for (const [schluessel, wert] of Object.entries(meta)) tx.objectStore('meta').put({ schluessel, wert });
  await fertig;
  if (anders) {
    kanal?.postMessage('');
    window.dispatchEvent(new Event('daten-geaendert'));
  }
  return passt;
}

/** Alle Nutzdaten auf einmal lesen. „haushalt“ ist dabei direkt der eine Datensatz. */
export async function ladeAlles() {
  const daten = await leseDatenstand();
  return { ...daten, haushalt: daten.haushalt[0] };
}

/** Gesamter Datenstand, wie er gespeichert ist (für die Sicherung) */
export async function leseDatenstand() {
  const db = await oeffne();
  const tx = db.transaction([...SAMMLUNGEN, 'meta']);
  const [meta, ...listen] = await Promise.all([
    alsVersprechen(tx.objectStore('meta').get('datenVersion')),
    ...SAMMLUNGEN.map((s) => alsVersprechen(tx.objectStore(s).getAll())),
  ]);
  return { version: meta.wert, ...Object.fromEntries(SAMMLUNGEN.map((s, i) => [s, listen[i]])) };
}

/**
 * Mehrere Schritte zusammen speichern: alles oder nichts.
 * Schritt = { sammlung, neu: datensatz } oder { sammlung, id, felder }. „felder“ darf eine
 * Funktion sein, die den gespeicherten Datensatz bekommt (so zählt immer der neueste Stand).
 * „stand“ (geaendertAm beim Öffnen des Formulars) verhindert, dass eine inzwischen eingetroffene
 * Änderung vom anderen Gerät oder aus einem anderen Fenster still überschrieben wird.
 * Liefert den Stand vorher, passend für macheRueckgaengig.
 */
export async function fuehreAus(schritte) {
  const db = await oeffne();
  const tx = db.transaction([...new Set(schritte.map((s) => s.sammlung))], 'readwrite');
  const fertig = abgeschlossen(tx);
  const jetzt = new Date().toISOString();
  const geaendertVon = geraeteName();
  const vorher = [];
  let fehler = null;
  for (const { sammlung, neu, id, felder, stand } of schritte) {
    const store = tx.objectStore(sammlung);
    if (neu) {
      vorher.push({ sammlung, id: neu.id, alt: null, jetzt });
      store.add({ ...neu, erstelltAm: jetzt, geaendertAm: jetzt, geaendertVon, geloeschtAm: null });
      continue;
    }
    const lesen = store.get(id);
    lesen.onsuccess = () => {
      const alt = lesen.result;
      try {
        if (!alt) throw new Error('Der Eintrag ist nicht mehr vorhanden.');
        if (stand && alt.geaendertAm !== stand) throw new Error('Der Eintrag wurde inzwischen auf einem anderen Gerät oder in einem anderen Fenster geändert. Bitte schließen und neu öffnen.');
        const neueFelder = typeof felder === 'function' ? felder(alt) : felder;
        vorher.push({ sammlung, id, alt, jetzt });
        store.put({ ...alt, ...neueFelder, id, geaendertAm: jetzt, geaendertVon });
      } catch (err) {
        fehler ??= err;
        try { tx.abort(); } catch { /* schon abgebrochen */ }
      }
    };
  }
  try { await fertig; } catch (err) { throw fehler ?? err; }
  meldeAenderung();
  return vorher;
}

/** Einzelne Felder eines Datensatzes ändern */
export const aendere = (sammlung, id, felder, stand) => fuehreAus([{ sammlung, id, felder, stand }]);

/** Stellt den Stand vor fuehreAus wieder her; dabei neu Angelegtes verschwindet */
export async function macheRueckgaengig(vorher) {
  const db = await oeffne();
  const tx = db.transaction([...new Set(vorher.map((v) => v.sammlung))], 'readwrite');
  const geaendertAm = new Date().toISOString();
  const fertig = abgeschlossen(tx);
  let veraltet = false;
  for (const { sammlung, id, alt, jetzt } of vorher) {
    const store = tx.objectStore(sammlung);
    const lesen = store.get(id);
    lesen.onsuccess = () => {
      if (veraltet) return;
      if (lesen.result?.geaendertAm !== jetzt) {
        veraltet = true;
        tx.abort();
      } else if (alt) store.put({ ...alt, geaendertAm, geaendertVon: geraeteName() });
      else store.delete(id);
    };
  }
  try { await fertig; } catch (err) {
    throw veraltet ? new Error('Rückgängig geht nicht mehr: Der Eintrag wurde inzwischen weiter geändert.') : err;
  }
  meldeAenderung();
}

/** Endgültig löschen: [{ sammlung, id }]. Nur für Einträge aus dem Papierkorb. */
export async function loescheEndgueltig(eintraege) {
  if (!eintraege.length) return;
  const db = await oeffne();
  const tx = db.transaction([...new Set(eintraege.map((e) => e.sammlung))], 'readwrite');
  for (const { sammlung, id } of eintraege) tx.objectStore(sammlung).delete(id);
  await abgeschlossen(tx);
  meldeAenderung();
}

/** Ersetzt den kompletten Datenstand (Sicherung einlesen) */
export async function ersetzeDatenstand(daten) {
  const db = await oeffne();
  const tx = db.transaction([...SAMMLUNGEN, 'meta'], 'readwrite');
  schreibeAlles(tx, daten);
  await abgeschlossen(tx);
  meldeAenderung();
}

/** Ersetzt in einer laufenden Transaktion alles durch den Datenstand (alles oder nichts) */
function schreibeAlles(tx, daten) {
  for (const s of SAMMLUNGEN) {
    const store = tx.objectStore(s);
    store.clear();
    for (const d of daten[s] ?? []) store.put(d);
  }
  tx.objectStore('meta').put({ schluessel: 'datenVersion', wert: daten.version });
}

/**
 * Beim App-Start: Startliste anlegen (erster Start) oder ältere Daten migrieren.
 * Neuere Daten führen zu einem Fehler und werden nie überschrieben.
 * Prüfen und Schreiben laufen in EINER Transaktion, auch wenn zwei Fenster gleichzeitig starten.
 */
export async function initialisiere() {
  if (!('indexedDB' in window)) throw new Error('Dieser Browser unterstützt keine lokale Datenbank (IndexedDB).');
  const db = await oeffne();
  const tx = db.transaction([...SAMMLUNGEN, 'meta'], 'readwrite');
  const fertig = abgeschlossen(tx);
  let fehler = null;
  try {
    const version = (await alsVersprechen(tx.objectStore('meta').get('datenVersion')))?.wert;
    if (version === undefined) {
      schreibeAlles(tx, startStand());
    } else if (version !== DATENMODELL_VERSION) {
      const daten = { version };
      for (const s of SAMMLUNGEN) daten[s] = await alsVersprechen(tx.objectStore(s).getAll());
      schreibeAlles(tx, migriereDaten(daten).daten);
    }
  } catch (err) {
    fehler = err;
    try { tx.abort(); } catch { /* schon beendet */ }
  }
  try { await fertig; } catch (err) { throw fehler ?? err; }
}
