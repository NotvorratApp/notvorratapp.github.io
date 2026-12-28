// Inhalt der gedruckten Notfallliste. Reine Funktionen ohne Oberfläche.

import { NACH_ABLAUF, geltendesDatum, istAbgelaufen, istAktiv, nachFefo, plusMonate, reichweiten, tageBis } from './rechnen.js';
import { BARGELD_ID, NOTFALLLISTE_ID } from './startdaten.js';

/** Bundesweit gültige Nummern; eigene Nummern trägt man auf dem Papier von Hand ein */
export const NOTRUFNUMMERN = [
  ['Feuerwehr und Rettungsdienst', '112'],
  ['Polizei', '110'],
  ['Ärztlicher Bereitschaftsdienst', '116 117'],
];

/**
 * Stellt den Bestand nach Lagerort zusammen, zuerst Ablaufendes oben.
 * Das Blatt hängt vielleicht offen aus: Notizen und Bargeld stehen nicht darauf.
 * Zeile = { posten, bedarf, datum, nachAblauf, pruefungUeberfaellig }
 */
export function erzeugeNotfallliste({ haushalt, bedarf, posten, lagerorte }, heute) {
  const zuBedarf = new Map(bedarf.map((b) => [b.id, b]));
  const orte = lagerorte.filter(istAktiv).sort((a, b) => a.reihenfolge - b.reihenfolge);
  const bekannt = new Set(orte.map((o) => o.id));
  const zeilen = posten.filter((p) => istAktiv(p) && ![BARGELD_ID, NOTFALLLISTE_ID].includes(p.bedarfId)).sort(nachFefo).map((p) => {
    const b = zuBedarf.get(p.bedarfId);
    return {
      posten: p,
      bedarf: b,
      datum: geltendesDatum(p),
      nachAblauf: istAbgelaufen(p, heute) ? NACH_ABLAUF[p.datumsart] : null,
      pruefungUeberfaellig: b.art === 'geraet' && Boolean(p.zuletztGeprueftAm) && tageBis(plusMonate(p.zuletztGeprueftAm, b.pruefintervallMonate), heute) < 0,
    };
  });
  return {
    reichweiten: reichweiten(bedarf, posten, haushalt, heute),
    gruppen: [
      ...orte.map((o) => ({ ort: o.name, zeilen: zeilen.filter((z) => z.posten.lagerortId === o.id) })),
      { ort: 'Ohne Lagerort', zeilen: zeilen.filter((z) => !bekannt.has(z.posten.lagerortId)) },
    ].filter((g) => g.zeilen.length),
  };
}

/**
 * Schritte zum Speichern nach einem gelungenen Ausdruck: Der Eintrag „Gedruckte Notfallliste“ gilt als vorhanden und
 * heute geprüft. Die Erinnerung nach 6 Monaten ergibt sich daraus wie bei jedem Gerät mit Prüfintervall.
 * Die feste Kennung verhindert einen doppelten Posten, wenn zwei Geräte zum ersten Mal drucken.
 */
export function schritteNachDruck({ bedarf, posten }, heute, festeId) {
  const b = bedarf.find((x) => x.id === NOTFALLLISTE_ID);
  const vorhanden = posten.filter((p) => p.bedarfId === NOTFALLLISTE_ID && istAktiv(p));
  const schritte = vorhanden.map((p) => ({ sammlung: 'posten', id: p.id, felder: { zuletztGeprueftAm: heute } }));
  if (!vorhanden.length) {
    schritte.push(posten.some((p) => p.id === festeId)
      ? { sammlung: 'posten', id: festeId, felder: { zuletztGeprueftAm: heute, geloeschtAm: null } }
      : { sammlung: 'posten', neu: {
        id: festeId, bedarfId: NOTFALLLISTE_ID, bezeichnung: b.name, anzahl: 1, inhalt: 1, datum: null, datumsart: 'ohne', gutBis: null,
        packungsinhalt: null, staerke: '', reichtTage: null,
        lagerortId: null, gekauftAm: null, notiz: '', zuletztGeprueftAm: heute,
      } });
  }
  if (b.entscheidung === 'offen') schritte.push({ sammlung: 'bedarf', id: b.id, felder: { entscheidung: 'gewollt' } });
  return schritte;
}
