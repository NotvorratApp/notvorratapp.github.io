// Sicherungsdatei: erzeugen, prüfen, vergleichen. Reine Funktionen ohne Oberfläche.
// Vor dem Einlesen wird alles geprüft, damit eine beschädigte Datei nie den Bestand ersetzt.

import { SAMMLUNGEN } from './daten.js';
import { EINHEITEN, PACKUNGSEINHEITEN } from './format.js';
import { DATENMODELL_VERSION, MIGRATIONEN, migriereDaten, pruefeVersion } from './migrationen.js';
import { istAktiv, zaehltMit } from './rechnen.js';
import { BEREICHE, HAUSHALT_ID } from './startdaten.js';

const FORMAT = 'vorrat-sicherung';

export function erzeugeSicherung(daten, erstelltAm) {
  return JSON.stringify({ format: FORMAT, erstelltAm, daten }, null, 1);
}

const istText = (x) => typeof x === 'string';
const istZahl = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;
const istGanz = (x) => Number.isInteger(x) && x > 0;
const istDatum = (x) => x === null || (istText(x) && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x)));
const istSoll = (x) => ['fest', 'jePersonUndTag'].includes(x?.typ) && istZahl(x.menge);

const PRUEFUNG = {
  haushalt: (d) => d.id === HAUSHALT_ID && istGanz(d.personen) && istGanz(d.zieltage)
    && ['baldTage', 'demnaechstTage', 'pruefungTage'].every((f) => istGanz(d.vorwarnung?.[f])),
  bedarf: (d) => istText(d.name) && BEREICHE.includes(d.bereich) && ['verbrauch', 'arznei', 'geraet', 'material'].includes(d.art)
    && EINHEITEN.includes(d.einheit) && istSoll(d.sollStandard) && (d.sollEigen === null || istSoll(d.sollEigen))
    && [1, 2, 3].includes(d.prioritaet) && ['offen', 'gewollt', 'nichtNoetig'].includes(d.entscheidung)
    && istText(d.quelle) && istText(d.hinweis) && istText(d.notiz) && Number.isFinite(d.reihenfolge)
    && (d.art !== 'geraet' || (istGanz(d.pruefintervallMonate) && istText(d.pruefaufgabe))),
  posten: (d, daten) => daten.bedarf.some((b) => b.id === d.bedarfId) && istText(d.bezeichnung) && istGanz(d.anzahl) && istZahl(d.inhalt)
    && (d.packungsinhalt === null || (istZahl(d.packungsinhalt?.menge) && PACKUNGSEINHEITEN.includes(d.packungsinhalt.einheit)))
    && istText(d.staerke) && (d.reichtTage === null || istGanz(d.reichtTage))
    && ['mhd', 'verbrauch', 'verfall', 'ohne'].includes(d.datumsart) && istText(d.notiz)
    && [d.datum, d.gutBis, d.gekauftAm, d.zuletztGeprueftAm].every(istDatum),
  lagerorte: (d) => istText(d.name) && Number.isFinite(d.reihenfolge),
};

/** Liest den Text einer Sicherungsdatei. Liefert { erstelltAm, daten } oder wirft einen verständlichen Fehler. */
export function liesSicherung(text) {
  let datei;
  try { datei = JSON.parse(text); } catch { throw new Error('Die Datei ist keine Sicherung oder beschädigt.'); }
  if (datei?.format !== FORMAT || !datei.daten) throw new Error('Das ist keine Sicherung der NotvorratApp.');
  return { erstelltAm: istText(datei.erstelltAm) ? datei.erstelltAm : null, daten: pruefeDatenstand(datei.daten) };
}

/** Prüft einen fremden Datenstand vollständig und bringt ihn auf das aktuelle Datenmodell */
export function pruefeDatenstand(roh) {
  // Zuerst die Version: Neuere Daten dürfen anders aufgebaut sein und sind deshalb nicht „beschädigt“
  if (Number.isInteger(roh?.version)) pruefeVersion(roh);
  for (const s of SAMMLUNGEN) {
    if (!Array.isArray(roh?.[s]) || !roh[s].every((d) => d && istText(d.id))) throw new Error(`Die Sicherung ist unvollständig (${s}).`);
  }
  const { daten } = migriereDaten(roh, MIGRATIONEN, DATENMODELL_VERSION);
  if (daten.haushalt.length !== 1) throw new Error('Die Sicherung ist unvollständig (haushalt).');
  for (const s of SAMMLUNGEN) {
    const gueltig = daten[s].every((d) => PRUEFUNG[s](d, daten) && istText(d.erstelltAm) && istText(d.geaendertAm) && (d.geloeschtAm === null || istText(d.geloeschtAm)));
    if (!gueltig || new Set(daten[s].map((d) => d.id)).size !== daten[s].length) throw new Error(`Die Sicherung ist beschädigt (${s}).`);
  }
  return daten;
}

const juengste = (daten) => SAMMLUNGEN.flatMap((s) => daten[s]).reduce((max, d) => (d.geaendertAm > max ? d.geaendertAm : max), '');

/** Vergleich jetzt ↔ Sicherung als [text, jetzt, sicherung] */
export function vergleicheStaende(jetzt, sicherung, datum) {
  const zeile = (text, f) => [text, f(jetzt), f(sicherung)];
  return [
    zeile('Personen / Tage', (d) => `${d.haushalt[0].personen} / ${d.haushalt[0].zieltage}`),
    zeile('Posten im Vorrat', (d) => d.posten.filter(istAktiv).length),
    zeile('Einträge der Bedarfsliste', (d) => d.bedarf.filter(zaehltMit).length),
    zeile('Lagerorte', (d) => d.lagerorte.filter(istAktiv).length),
    zeile('Im Papierkorb', (d) => SAMMLUNGEN.flatMap((s) => d[s]).filter((x) => !istAktiv(x)).length),
    zeile('Zuletzt geändert', (d) => datum(juengste(d))),
  ];
}
