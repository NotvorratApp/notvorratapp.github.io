// Inhalt der Vorratstabelle: gruppieren, gleichartige Posten zusammenfassen, filtern, sortieren.
// Reine Funktionen ohne Oberfläche. Zusammengefasst wird nur die Anzeige, die Posten bleiben einzeln gespeichert.

import { STUFEN, ampel, geltendesDatum, istAktiv, menge, nachFefo } from './rechnen.js';

const runde = (zahl) => Math.round(zahl * 1000) / 1000;
const summe = (liste, wert) => runde(liste.reduce((s, x) => s + wert(x), 0));

/** Gleichartig = alles gleich außer der Menge. Andere Wirkstärke oder Packungseinheit ist nicht gleichartig. */
const schluessel = (p) => JSON.stringify([p.bezeichnung.trim().toLocaleLowerCase('de'), geltendesDatum(p), p.datumsart, Boolean(p.gutBis), p.lagerortId,
  p.zuletztGeprueftAm, p.staerke.trim().toLocaleLowerCase('de'), p.packungsinhalt?.einheit ?? null, p.reichtTage === null]);

/** Ablauf zum Sortieren: „noch nie geprüft“ steht heute an, ohne Datum kommt immer zuletzt */
const ablaufWert = (m, heute) => (m.stufe === 'ohne' ? null : m.datum ?? heute);

const text = (a, b) => a.localeCompare(b, 'de', { numeric: true, sensitivity: 'base' });

/** Vergleicht zwei Zeilen oder Gruppen nach einer Spalte. Leeres steht in beiden Richtungen unten. */
function vergleicher({ spalte, ab }, heute) {
  const wert = {
    was: (z) => z.name, menge: (z) => z.menge, ort: (z) => z.ort, prioritaet: (z) => z.bedarf.prioritaet,
    ablauf: (z) => ablaufWert(z.meldung, heute),
  }[spalte];
  return (x, y) => {
    const [a, b] = [wert(x), wert(y)];
    if (a === null || b === null) return a === b ? text(x.name, y.name) : a === null ? 1 : -1;
    // Mengen sind nur in derselben Einheit vergleichbar
    if (spalte === 'menge' && x.bedarf.einheit !== y.bedarf.einheit) return text(x.bedarf.einheit, y.bedarf.einheit);
    const v = typeof a === 'string' ? text(a, b) : a - b;
    return (ab ? -v : v) || text(x.name, y.name);
  };
}

/**
 * wahl: { suche, sortierung: { spalte, ab }, filter: { bereich, prioritaet, ort, zustand } } (leer = alle)
 * Liefert Gruppen { bedarf, name, zeilen, menge, meldung, ort }; Zeile = { bedarf, name, posten, menge, meldung, ort }.
 * ort ist der Name, null ohne Ort; bei Gruppen mit mehreren Orten steht dort die Zahl der Orte in „orte“.
 */
export function erzeugeVorratsliste({ haushalt, bedarf, posten, lagerorte }, { suche = '', sortierung, filter = {} }, heute) {
  const zuBedarf = new Map(bedarf.map((b) => [b.id, b]));
  const orte = new Map(lagerorte.filter(istAktiv).map((o) => [o.id, o.name]));
  const wort = suche.trim().toLocaleLowerCase('de');
  const vergleiche = vergleicher(sortierung, heute);

  const gruppen = new Map();
  for (const p of posten.filter(istAktiv).sort(nachFefo)) {
    const b = zuBedarf.get(p.bedarfId);
    const ort = orte.get(p.lagerortId) ?? null;
    const meldung = ampel(p, b, haushalt.vorwarnung, heute);
    if (filter.bereich && b.bereich !== filter.bereich) continue;
    if (filter.prioritaet && String(b.prioritaet) !== String(filter.prioritaet)) continue;
    if (filter.ort && (filter.ort === 'ohne' ? ort !== null : p.lagerortId !== filter.ort)) continue;
    if (filter.zustand && meldung.stufe !== filter.zustand) continue;
    if (wort && !`${p.bezeichnung} ${b.name} ${ort ?? ''} ${p.notiz}`.toLocaleLowerCase('de').includes(wort)) continue;
    if (!gruppen.has(b.id)) gruppen.set(b.id, { bedarf: b, zeilen: new Map() });
    const { zeilen } = gruppen.get(b.id);
    const s = schluessel({ ...p, lagerortId: ort });
    if (!zeilen.has(s)) zeilen.set(s, { bedarf: b, name: p.bezeichnung, posten: [], meldung, ort });
    zeilen.get(s).posten.push(p);
  }

  return [...gruppen.values()].map(({ bedarf: b, zeilen }) => {
    const liste = [...zeilen.values()].map((z) => ({ ...z, menge: summe(z.posten, menge) })).sort(vergleiche);
    const namen = new Set(liste.map((z) => z.ort));
    return {
      bedarf: b, name: b.name, zeilen: liste, menge: summe(liste, (z) => z.menge),
      // Was am dringendsten ist, steht auch an der zugeklappten Gruppe
      meldung: liste.map((z) => z.meldung).sort((x, y) => STUFEN.indexOf(x.stufe) - STUFEN.indexOf(y.stufe)
        || (ablaufWert(x, heute) ?? '').localeCompare(ablaufWert(y, heute) ?? ''))[0],
      ort: namen.size === 1 ? liste[0].ort : null, orte: namen.size,
    };
  }).sort(vergleiche);
}

/** Summe der Packungsinhalte einer Zeile, z. B. { menge: 40, einheit: "Tabletten" } (oder null) */
export const packungssumme = (liste) => (liste.every((p) => p.packungsinhalt)
  ? { menge: summe(liste, (p) => p.anzahl * p.packungsinhalt.menge), einheit: liste[0].packungsinhalt.einheit } : null);
