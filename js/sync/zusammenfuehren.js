// Zusammenführen zweier Datenstände. Reine Funktionen ohne Datenbank und Netz.
//
// Drei-Wege-Vergleich je Datensatz:
//   basis = letzter Stand, den beide Seiten kannten · lokal = dieses Gerät · fern = Drive
//   lokal wie fern   → nichts zu tun
//   lokal wie basis  → nur das andere Gerät hat geändert (oder gelöscht): fern übernehmen
//   fern wie basis   → nur dieses Gerät hat geändert (oder gelöscht): lokal behalten
//   sonst            → KONFLIKT, der Nutzer entscheidet. So wird nie still überschrieben.

import { SAMMLUNGEN, stabil } from '../daten.js';
import { startStand } from '../startdaten.js';

const nachId = (liste) => new Map((liste ?? []).map((x) => [x.id, x]));

/** Inhalt ohne Stempel: Wer etwas ändert und zurücknimmt, erzeugt so keinen Konflikt */
function inhalt(d) {
  if (!d) return null;
  const { erstelltAm, geaendertAm, geaendertVon, ...rest } = d;
  return stabil({ ...rest, geloeschtAm: Boolean(rest.geloeschtAm) });
}
const gleich = (a, b) => inhalt(a) === inhalt(b);

/** Gleicher Inhalt, verschiedene Stempel: beide Geräte müssen dieselbe Fassung wählen */
const neuere = (a, b) => {
  if (!a || !b) return a ?? b;
  if (a.geaendertAm !== b.geaendertAm) return a.geaendertAm > b.geaendertAm ? a : b;
  return stabil(a) > stabil(b) ? a : b;
};

/** Wie viele Datensätze unterscheiden sich inhaltlich? */
export function anzahlUnterschiede(a, b) {
  let n = 0;
  for (const s of SAMMLUNGEN) {
    const x = nachId(a[s]);
    const y = nachId(b[s]);
    for (const id of new Set([...x.keys(), ...y.keys()])) if (!gleich(x.get(id), y.get(id))) n += 1;
  }
  return n;
}

/**
 * Führt zusammen. basis null = kein gemeinsamer Stand bekannt: dann ist jeder Unterschied ein Konflikt,
 * außer ein Datensatz existiert nur auf einer Seite.
 * Ergebnis: { daten, konflikte: [{ sammlung, id, lokal, fern }] }; bei Konflikten steht vorläufig lokal.
 */
export function fuehreZusammen(basis, lokal, fern) {
  const daten = { version: lokal.version };
  const konflikte = [];
  for (const s of SAMMLUNGEN) {
    const b = nachId(basis?.[s]);
    const l = nachId(lokal[s]);
    const f = nachId(fern[s]);
    daten[s] = [];
    for (const id of new Set([...l.keys(), ...f.keys()])) {
      const [bw, lw, fw] = [b.get(id), l.get(id), f.get(id)];
      let wahl;
      if (gleich(lw, fw)) wahl = neuere(lw, fw);
      else if (!bw && (!lw || !fw)) wahl = lw ?? fw; // nur auf einer Seite neu angelegt
      else if (bw && gleich(lw, bw)) wahl = fw;
      else if (bw && gleich(fw, bw)) wahl = lw;
      else {
        konflikte.push({ sammlung: s, id, lokal: lw ?? null, fern: fw ?? null });
        wahl = lw;
      }
      if (wahl) daten[s].push(wahl);
    }
  }
  return { daten, konflikte };
}

/** Wendet die Antworten an: Map(id → 'lokal' | 'fern'). Fehlt eine Antwort, ist das ein Fehler. */
export function loeseKonflikte(daten, konflikte, antworten) {
  const neu = { ...daten };
  for (const k of konflikte) {
    const seite = antworten.get(k.id);
    if (seite !== 'lokal' && seite !== 'fern') throw new Error('Nicht alle Konflikte sind entschieden.');
    neu[k.sammlung] = neu[k.sammlung].filter((x) => x.id !== k.id);
    if (k[seite]) neu[k.sammlung].push(k[seite]);
  }
  return neu;
}

/**
 * Stellt Zusammenhänge wieder her, die beim Zusammenführen einzelner Datensätze reißen können:
 * Löscht ein Gerät einen Bedarf, während das andere dazu etwas erfasst, bleibt der Bedarf erhalten.
 * quellen = Stände, in denen ein fehlender Bedarf noch zu finden ist.
 */
export function repariere(daten, quellen) {
  const bedarf = nachId(daten.bedarf);
  for (const p of daten.posten) {
    const b = bedarf.get(p.bedarfId) ?? quellen.map((q) => q?.bedarf.find((x) => x.id === p.bedarfId)).find(Boolean);
    if (!b) throw new Error('Ein Posten gehört zu keinem Eintrag der Bedarfsliste. Es wurde nichts geändert.');
    bedarf.set(b.id, b.geloeschtAm && !p.geloeschtAm ? { ...b, geloeschtAm: null } : b);
  }
  return { ...daten, bedarf: [...bedarf.values()] };
}

/** Nur die Startliste, noch nichts Eigenes? */
export const istFrischerStand = (daten) => anzahlUnterschiede(daten, startStand()) === 0;

/**
 * Welche Backups dürfen weg? Behalten werden die 30 neuesten und je Tag der letzten 30 Tage das neueste.
 * backups: [{ id, zeit (ISO) }]
 */
export function backupsZumLoeschen(backups, jetzt = new Date(), anzahl = 30, tage = 30) {
  const sortiert = [...backups].sort((a, b) => b.zeit.localeCompare(a.zeit));
  const behalten = new Set(sortiert.slice(0, anzahl).map((x) => x.id));
  const grenze = new Date(jetzt.getTime() - tage * 86400000).toISOString().slice(0, 10);
  const gesehen = new Set();
  for (const x of sortiert) {
    const tag = x.zeit.slice(0, 10);
    if (tag < grenze || gesehen.has(tag)) continue;
    gesehen.add(tag);
    behalten.add(x.id);
  }
  return sortiert.filter((x) => !behalten.has(x.id));
}
