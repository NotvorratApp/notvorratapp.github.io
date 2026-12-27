// Ablauf des Abgleichs, unabhängig von Browser und Google (so mit zwei gedachten Geräten testbar).
//
// Drive kennt kein „nur speichern, wenn sich nichts geändert hat“. Laden zwei Geräte gleichzeitig hoch,
// verdeckt die spätere Fassung die frühere. Deshalb trägt jede Fassung ein Kennzeichen (schreibId) und
// ihren „verlauf“: die Kennzeichen aller Fassungen, die in ihr stecken. Damit gilt:
//  - Nach dem Hochladen sieht das Gerät im Versionsverlauf nach, ob dazwischen eine fremde Fassung lag,
//    und führt sie nachträglich zusammen. Bis das erledigt ist, bleibt „pruefeAb“ gespeichert.
//  - Fehlt umgekehrt der eigene letzte Stand im verlauf der Drive-Fassung, wurde ER verdeckt. Dann dient
//    ein älterer gemeinsamer Stand als Vergleich, sonst sähen eigene Änderungen wie zurückgenommen aus.

import { gleicherStand } from '../daten.js';
import { DATENMODELL_VERSION, migriereDaten } from '../migrationen.js';
import { erzeugeSicherung, pruefeDatenstand } from '../sicherung.js';
import { startStand } from '../startdaten.js';
import { backupsZumLoeschen, fuehreZusammen, istFrischerStand, loeseKonflikte, repariere } from './zusammenfuehren.js';

const FORMAT = 'vorrat-daten';
const MERK = 'abgleich'; // meta: { dateiId, revision, schreibId, verlauf, daten, vorbasis, pruefeAb }
const MAX_VERLAUF = 1000;
const MAX_DURCHLAEUFE = 8;

/** Abgleich bleibt absichtlich offen, z. B. weil der Nutzer später entscheiden will */
export class Aufgeschoben extends Error {}

const neueKennung = () => crypto.randomUUID().slice(0, 13);

/** Liest eine Fassung der Datendatei; wirft bei beschädigten oder neueren Daten */
export function liesFassung(text) {
  let datei;
  try { datei = JSON.parse(text); } catch { datei = null; }
  if (datei?.format !== FORMAT || typeof datei.schreibId !== 'string' || !Array.isArray(datei.verlauf)) {
    throw new Error('Die Daten in Google Drive sind nicht lesbar. Es wurde nichts verändert.');
  }
  return { schreibId: datei.schreibId, verlauf: datei.verlauf, daten: pruefeDatenstand(datei.daten) };
}

/**
 * db: { leseDatenstand, leseMeta, schreibeMeta, ersetzeWennGleich }
 * frage: { erstesVerbinden(), konflikte(liste, stand) }, beide liefern null für „später“
 * ruhe(): wartet, bis kein Dialog mehr offen ist
 */
export function erzeugeAblauf({ db, drive, frage, ruhe = async () => {}, pause = async () => {}, jetzt = () => new Date() }) {
  const aktuell = (daten) => (daten.version === DATENMODELL_VERSION ? daten : migriereDaten(daten).daten);

  /** Gemerkter Stand vom letzten Abgleich; nach einem App-Update auf das neue Datenmodell gebracht */
  async function liesMerk() {
    const m = await db.leseMeta(MERK);
    if (!m) return null;
    return { ...m, daten: aktuell(m.daten), vorbasis: m.vorbasis && { ...m.vorbasis, daten: aktuell(m.vorbasis.daten) } };
  }

  async function backup(daten, zusatz = '') {
    const zeit = jetzt().toISOString();
    await drive.speichereBackup(`vorrat-backup-${zeit.slice(0, 19).replaceAll(':', '-')}${zusatz}.json`, erzeugeSicherung(daten, zeit));
    for (const alt of backupsZumLoeschen(await drive.backups(), jetzt())) await drive.inPapierkorb(alt.id);
  }

  // Das Backup nach dem Hochladen ist Zugabe und läuft im Hintergrund: Die Daten sind dann schon in Drive.
  // Folgen mehrere Änderungen schnell aufeinander, wird nur der neueste Stand gesichert.
  let wartend = null;
  let backupLaeuft = null;
  function sichereImHintergrund(daten) {
    wartend = daten;
    backupLaeuft ??= (async () => {
      while (wartend) {
        const stand = wartend;
        wartend = null;
        try { await backup(stand); } catch (err) { console.warn('Backup nicht möglich:', err); }
      }
      backupLaeuft = null;
    })();
  }

  const lade = async (id, revision) => {
    const text = await drive.ladeFassung(id, revision);
    return text === null ? null : liesFassung(text);
  };

  /** Neuester Stand, der in BEIDEN Seiten steckt (oder null) */
  async function findeBasis(kandidaten, fern, verlauf, dateiId) {
    const enthalten = new Set([...fern.verlauf, fern.schreibId]);
    const treffer = kandidaten.find((k) => k && enthalten.has(k.schreibId));
    if (treffer) return treffer.daten;
    if (!verlauf.length) return null;
    const eigene = new Set(verlauf);
    for (const revision of (await drive.fassungen(dateiId)).reverse().slice(0, 30)) {
      let f = null;
      try { f = await lade(dateiId, revision); } catch { /* unlesbare alte Fassung überspringen */ }
      if (f && enthalten.has(f.schreibId) && eigene.has(f.schreibId)) return f.daten;
    }
    return null;
  }

  /** Haupt-Datei und etwaige Doppelgänger. Bekannte Datei direkt abfragen: Die Suche hinkt manchmal nach. */
  let doppelteGeprueft = false;
  async function findeDateien(merk) {
    const bekannt = merk && await drive.kopf(merk.dateiId);
    if (bekannt && doppelteGeprueft) return [bekannt];
    const gefunden = await drive.datenDateien();
    doppelteGeprueft = true;
    if (bekannt && !gefunden.some((d) => d.id === bekannt.id)) gefunden.push(bekannt);
    return gefunden;
  }

  /** Ein Durchlauf. Liefert false, wenn sich zwischendurch etwas geändert hat und er wiederholt werden muss. */
  async function durchlauf() {
    let merk = await liesMerk();
    const lokal = await db.leseDatenstand();
    const [haupt, ...doppelte] = await findeDateien(merk);
    if (!haupt) return hochladen(null, lokal, merk);

    const gleicheDatei = merk?.dateiId === haupt.id;
    if (gleicheDatei && merk.revision === haupt.revision && !merk.pruefeAb && !doppelte.length) {
      return gleicherStand(lokal, merk.daten) || hochladen(haupt, lokal, merk);
    }

    // Alles einsammeln, was dieses Gerät noch nicht kennt: verdeckte Fassungen, Drive-Stand, Doppelgänger
    let verlauf = merk?.verlauf ?? [];
    const kopf = await lade(haupt.id, haupt.revision);
    if (!kopf) return false; // Fassung ist gerade ersetzt worden
    const fremde = [];
    if (gleicheDatei && merk.pruefeAb) {
      const alle = await drive.fassungen(haupt.id);
      for (const revision of alle.slice(alle.indexOf(merk.pruefeAb) + 1).slice(-30)) {
        if (revision === merk.revision || revision === haupt.revision) continue;
        const f = await lade(haupt.id, revision);
        if (f) fremde.push(f);
      }
    }
    fremde.push(kopf);
    for (const d of doppelte) {
      const f = await lade(d.id, d.revision);
      if (!f) return false;
      fremde.push(f);
    }

    let ergebnis = lokal;
    const kandidaten = [merk && { schreibId: merk.schreibId, daten: merk.daten }, merk?.vorbasis];
    const quellen = [lokal, merk?.daten];
    let sichern = false;
    for (const fern of fremde) {
      if (verlauf.includes(fern.schreibId)) continue;
      quellen.push(fern.daten);
      let nurFern = false;
      if (!merk && !istFrischerStand(lokal) && !istFrischerStand(fern.daten) && !gleicherStand(lokal, fern.daten)) {
        await ruhe();
        const wahl = await frage.erstesVerbinden();
        if (!wahl) throw new Aufgeschoben('Erstes Verbinden ist noch nicht entschieden.');
        nurFern = wahl === 'fern';
      }
      if (nurFern) {
        ergebnis = fern.daten;
        sichern = true;
      } else {
        // Beim ersten Verbinden ist die Startliste der gemeinsame Stand (feste Kennungen auf allen Geräten)
        const basis = await findeBasis(kandidaten, fern, verlauf, haupt.id) ?? (merk ? null : startStand());
        const { daten, konflikte } = fuehreZusammen(basis, ergebnis, fern.daten);
        ergebnis = daten;
        if (konflikte.length) {
          await ruhe();
          const antworten = await frage.konflikte(konflikte, ergebnis);
          if (!antworten) throw new Aufgeschoben(`${konflikte.length === 1 ? '1 Eintrag wurde' : `${konflikte.length} Einträge wurden`} auf beiden Geräten geändert.`);
          ergebnis = loeseKonflikte(ergebnis, konflikte, antworten);
          sichern = true;
        }
      }
      ergebnis = repariere(ergebnis, quellen);
      verlauf = [...new Set([...verlauf, ...fern.verlauf, fern.schreibId])].slice(-MAX_VERLAUF);
      kandidaten.unshift({ schreibId: fern.schreibId, daten: fern.daten });
    }
    // Hier verworfene Fassungen bleiben als Backup erhalten
    if (sichern) await backup(lokal, '-vor-zusammenfuehren');

    merk = {
      dateiId: haupt.id, revision: haupt.revision, schreibId: kopf.schreibId, verlauf, daten: kopf.daten,
      vorbasis: merk && { schreibId: merk.schreibId, daten: merk.daten }, pruefeAb: null,
    };
    await ruhe(); // nie unter einem offenen Formular die Daten austauschen
    if (!await db.ersetzeWennGleich(lokal, ergebnis, { [MERK]: merk })) return false;
    if (!gleicherStand(ergebnis, kopf.daten) && !await hochladen(haupt, ergebnis, merk)) return false;
    for (const d of doppelte) await drive.inPapierkorb(d.id);
    return true;
  }

  async function hochladen(datei, daten, merk) {
    if (datei && (await drive.kopf(datei.id))?.revision !== datei.revision) return false;
    const schreibId = neueKennung();
    const verlauf = [...(merk?.verlauf ?? []), schreibId].slice(-MAX_VERLAUF);
    const neu = await drive.speichereDaten(datei?.id ?? null, JSON.stringify({ format: FORMAT, schreibId, verlauf, daten }));
    const neuerMerk = {
      dateiId: neu.id, revision: neu.revision, schreibId, verlauf, daten,
      vorbasis: merk && { schreibId: merk.schreibId, daten: merk.daten }, pruefeAb: datei?.revision ?? null,
    };
    await db.schreibeMeta(MERK, neuerMerk);
    if (!datei) {
      doppelteGeprueft = false; // vielleicht hat das andere Gerät gerade auch angelegt
      sichereImHintergrund(daten);
      return true;
    }
    const alle = await drive.fassungen(neu.id);
    if (alle.slice(alle.indexOf(datei.revision) + 1).some((r) => r !== neu.revision)) return false;
    await db.schreibeMeta(MERK, { ...neuerMerk, pruefeAb: null });
    sichereImHintergrund(daten);
    return true;
  }

  return {
    async gleicheAb() {
      for (let i = 0; i < MAX_DURCHLAEUFE; i++) {
        if (await durchlauf()) return;
        await pause(i);
      }
      throw new Error('Das andere Gerät speichert gerade. Bitte gleich noch einmal versuchen.');
    },
    /** Wartet auf ein noch laufendes Backup (für Tests) */
    backupFertig: async () => { while (backupLaeuft) await backupLaeuft; },
    /** Datenstand beim letzten Abgleich (oder null) */
    async stand() {
      return (await liesMerk())?.daten ?? null;
    },
  };
}
