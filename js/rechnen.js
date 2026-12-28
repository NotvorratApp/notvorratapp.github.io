// Rechenlogik ohne Oberfläche und ohne Datenbank. Ergebnisse werden nie gespeichert.

/** Auf 3 Nachkommastellen runden (Gramm bzw. Milliliter), gegen Rechenreste wie 1,3200000000000003 */
const runde = (zahl) => Math.round(zahl * 1000) / 1000;

/** Geltende Soll-Angabe: eigene Menge des Nutzers, sonst der Standard */
export const geltendesSoll = (bedarf) => bedarf.sollEigen ?? bedarf.sollStandard;

/** Menge für den ganzen Haushalt aus einer Soll-Angabe */
export function rechneSoll({ typ, menge }, { personen, zieltage }) {
  if (typ === 'fest') return menge;
  if (typ === 'jePersonUndTag') return runde(menge * personen * zieltage);
  throw new Error(`Unbekannte Soll-Art: ${typ}`);
}

/** Sollmenge eines Bedarfs für den Haushalt */
export const sollmenge = (bedarf, haushalt) => rechneSoll(geltendesSoll(bedarf), haushalt);

/** Nicht im Papierkorb */
export const istAktiv = (datensatz) => !datensatz.geloeschtAm;

/** Zählt mit (alles außer „nicht nötig“) */
export const zaehltMit = (bedarf) => istAktiv(bedarf) && bedarf.entscheidung !== 'nichtNoetig';

/** Nächster noch nicht geprüfter Bedarf nach der Stelle i, am Ende wieder von vorn (oder undefined) */
export const naechsterOffener = (liste, i) => [...liste.slice(i + 1), ...liste.slice(0, i + 1)].find((b) => b.entscheidung === 'offen');

/* ---------- Datum (immer "JJJJ-MM-TT") ---------- */

const alsZeit = (iso) => Date.parse(`${iso}T00:00:00Z`);
const TAG = 86400000;

/** Tage von heute bis zum Datum; negativ = vorbei */
export const tageBis = (iso, heute) => Math.round((alsZeit(iso) - alsZeit(heute)) / TAG);

/** Monate weiterzählen; gibt es den Tag dort nicht, gilt der Monatsletzte (31.01. + 1 → 28.02.) */
export function plusMonate(iso, monate) {
  const [j, m, t] = iso.split('-').map(Number);
  const letzter = new Date(Date.UTC(j, m + monate, 0)).getUTCDate();
  return new Date(Date.UTC(j, m - 1 + monate, Math.min(t, letzter))).toISOString().slice(0, 10);
}

/* ---------- Posten ---------- */

/** Was nach dem Datum zu tun ist. Lebensmittel mit MHD werden geprüft, nicht entsorgt. */
export const NACH_ABLAUF = { mhd: 'prüfen', verbrauch: 'entsorgen', verfall: 'ersetzen' };

/** Bis wann der Posten zählt: nach „geprüft, noch gut“ gilt das neue Datum, aber nur beim MHD */
export const geltendesDatum = (p) => (p.datumsart === 'mhd' && p.gutBis ? p.gutBis : p.datum);

/** Abgelaufen ab dem Tag NACH dem Datum */
export function istAbgelaufen(p, heute) {
  const datum = geltendesDatum(p);
  return Boolean(datum) && tageBis(datum, heute) < 0;
}

export const menge = (p) => runde(p.anzahl * p.inhalt);

const RANG = { abgelaufen: 0, bald: 1, demnaechst: 2, gut: 3, ohne: 4 };
export const STUFEN = Object.keys(RANG);

/**
 * Alles, was zu einem Posten zu melden ist: Ablauf und (bei Geräten) Prüfung.
 * Liefert [{ was: 'datum' | 'pruefung', stufe, datum, tage }], die dringendste Meldung zuerst.
 */
export function postenMeldungen(p, bedarf, vorwarnung, heute) {
  const liste = [];
  const datum = geltendesDatum(p);
  if (datum) {
    const tage = tageBis(datum, heute);
    const stufe = tage < 0 ? 'abgelaufen' : tage <= vorwarnung.baldTage ? 'bald' : tage <= vorwarnung.demnaechstTage ? 'demnaechst' : 'gut';
    liste.push({ was: 'datum', stufe, datum, tage });
  }
  if (bedarf.art === 'geraet') {
    if (!p.zuletztGeprueftAm) {
      liste.push({ was: 'pruefung', stufe: 'bald', datum: null, tage: null });
    } else {
      const faellig = plusMonate(p.zuletztGeprueftAm, bedarf.pruefintervallMonate);
      const tage = tageBis(faellig, heute);
      // Höchstens ein Viertel des Intervalls vorwarnen: sonst wäre eine monatliche Prüfung immer „bald fällig“
      const vorher = Math.min(vorwarnung.pruefungTage, Math.floor((bedarf.pruefintervallMonate * 30) / 4));
      liste.push({ was: 'pruefung', stufe: tage < 0 ? 'abgelaufen' : tage <= vorher ? 'bald' : 'gut', datum: faellig, tage });
    }
  }
  return liste.sort((a, b) => RANG[a.stufe] - RANG[b.stufe]);
}

/** Ampel eines Postens = dringendste Meldung */
export const ampel = (p, bedarf, vorwarnung, heute) => postenMeldungen(p, bedarf, vorwarnung, heute)[0]
  ?? { was: 'ohne', stufe: 'ohne', datum: null, tage: null };

const vergleiche = (a, b) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1);

/** FEFO: zuerst, was zuerst abläuft; sonst nach Kaufdatum (FIFO). Ohne Datum ans Ende. */
export const nachFefo = (a, b) => vergleiche(geltendesDatum(a), geltendesDatum(b))
  || vergleiche(a.gekauftAm, b.gekauftAm) || vergleiche(a.erstelltAm, b.erstelltAm);

/** Felder nach einer Entnahme. Die letzte Packung geht mit ihrer Anzahl in den Papierkorb. */
export function nachEntnahme(p, anzahl, jetzt) {
  if (anzahl > p.anzahl) throw new Error(`Es sind nur ${p.anzahl} da.`);
  return anzahl === p.anzahl ? { geloeschtAm: jetzt } : { anzahl: p.anzahl - anzahl };
}

/* ---------- Bestand, Lücken, Reichweite ---------- */

/** Bestand eines Bedarfs; Abgelaufenes zählt nicht und wird getrennt ausgewiesen */
export function bestand(bedarf, posten, heute) {
  let vorhanden = 0;
  let ueberMhd = 0; // darf man prüfen und ggf. weiter zählen
  let abgelaufen = 0; // Verbrauchs- oder Verfallsdatum vorbei
  for (const p of posten) {
    if (p.bedarfId !== bedarf.id || !istAktiv(p)) continue;
    if (!istAbgelaufen(p, heute)) vorhanden += menge(p);
    else if (p.datumsart === 'mhd') ueberMhd += menge(p);
    else abgelaufen += menge(p);
  }
  return { vorhanden: runde(vorhanden), ueberMhd: runde(ueberMhd), abgelaufen: runde(abgelaufen) };
}

/**
 * Für Posten mit „reicht für … Tage“ (Dauermedikamente): Summe der Tage. null = keine Angabe in Tagen,
 * dann heißt „vorhanden“: reicht für alle Zieltage.
 */
export function tageAbdeckung(bedarf, posten, heute) {
  const da = posten.filter((p) => p.bedarfId === bedarf.id && istAktiv(p) && !istAbgelaufen(p, heute));
  return da.length && da.every((p) => p.reichtTage) ? da.reduce((summe, p) => summe + p.reichtTage, 0) : null;
}

/** Fehlmenge = Soll − Bestand, nie negativ; „nicht nötig“ fehlt nie */
export const fehlmenge = (bedarf, posten, haushalt, heute) => (zaehltMit(bedarf)
  ? (tageAbdeckung(bedarf, posten, heute) ?? Infinity) < haushalt.zieltage ? sollmenge(bedarf, haushalt) : Math.max(0, runde(sollmenge(bedarf, haushalt) - bestand(bedarf, posten, heute).vorhanden)) : 0);

/** Stand eines Bedarfs in der Bestandsaufnahme. „offen“ heißt: noch nicht geprüft, auch wenn schon etwas erfasst ist. */
export function bedarfsStand(bedarf, posten, haushalt, heute) {
  if (bedarf.entscheidung !== 'gewollt') return bedarf.entscheidung;
  if (fehlmenge(bedarf, posten, haushalt, heute) === 0) return 'vorhanden';
  return bestand(bedarf, posten, heute).vorhanden > 0 ? 'teilweise' : 'fehlt';
}

/** Alle Lücken, nach Priorität und Reihenfolge der Liste */
export const luecken = (bedarf, posten, haushalt, heute) => bedarf
  .map((b) => ({ bedarf: b, fehlt: fehlmenge(b, posten, haushalt, heute), bestand: bestand(b, posten, heute), tage: tageAbdeckung(b, posten, heute) }))
  .filter((l) => l.fehlt > 0)
  .sort((a, b) => a.bedarf.prioritaet - b.bedarf.prioritaet || a.bedarf.reihenfolge - b.bedarf.reihenfolge);

/** Reichweite in Tagen, auf eine Nachkommastelle abgerundet */
export function reichweite(bedarf, posten, haushalt, heute) {
  const proTag = geltendesSoll(bedarf).menge * haushalt.personen;
  return Math.floor(runde(bestand(bedarf, posten, heute).vorhanden / proTag) * 10 + 1e-6) / 10;
}

/**
 * Reichweite für Wasser und die schwächste der sechs Lebensmittelgruppen.
 * Eigene Einträge bleiben außen vor. Fehlt eine Seite („nicht nötig“), steht dort null.
 */
export function reichweiten(bedarf, posten, haushalt, heute) {
  const gruppen = bedarf.filter((b) => zaehltMit(b) && !b.eigen && b.sollStandard.typ === 'jePersonUndTag')
    .sort((a, b) => a.reihenfolge - b.reihenfolge)
    .map((b) => ({ bedarf: b, tage: reichweite(b, posten, haushalt, heute) }));
  return {
    wasser: gruppen.find((g) => g.bedarf.bereich === 'Wasser') ?? null,
    schwaechste: gruppen.filter((g) => g.bedarf.bereich === 'Lebensmittel')
      .reduce((min, g) => (min === null || g.tage < min.tage ? g : min), null),
  };
}
