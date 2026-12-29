// Gemeinsame Teile mehrerer Ansichten: Texte zu Posten, Ampel-Etikett, Speichern mit „Rückgängig“.

import { fuehreAus, macheRueckgaengig } from '../db.js';
import { h } from '../dom.js';
import { formatDatum, formatInhalt, formatMenge, formatPackungsinhalt, formatZahl, istZaehlbar } from '../format.js';
import { NACH_ABLAUF, bestand, istAktiv, menge, sollmenge, tageAbdeckung } from '../rechnen.js';
import { MERKPOSTEN_IDS } from '../startdaten.js';
import { datenGeaendert, toast } from '../ui.js';

export const PRIORITAET = { 1: 'Muss', 2: 'Empfohlen', 3: 'Optional' };
export const STUFE = { abgelaufen: 'Abgelaufen oder überfällig', bald: 'Bald fällig', demnaechst: 'Demnächst fällig', gut: 'In Ordnung', ohne: 'Ohne Datum' };
export const SYMBOL = { abgelaufen: '✕', bald: '!', demnaechst: '◔', gut: '✓', ohne: '–' };

const tageFormat = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** 6 → „6,0“ */
export const formatTage = (tage) => tageFormat.format(tage);

export const mehrzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

/** Stand eines Bedarfs (bedarfsStand in rechnen.js): Symbol, Text und Farbe; nie nur über Farbe */
export const STAND = {
  offen: ['?', 'Noch offen', 'bald'],
  vorhanden: ['✓', 'Vorhanden', 'gut'],
  teilweise: ['◔', 'Teilweise vorhanden', 'demnaechst'],
  fehlt: ['✕', 'Fehlt', 'abgelaufen'],
  nichtNoetig: ['–', 'Brauchen wir nicht', 'ohne'],
};
/** Namen der gespeicherten Entscheidung; „gewollt“ heißt für den Nutzer „Brauchen wir“ */
export const ENTSCHEIDUNG = { offen: 'Offen', gewollt: 'Brauchen wir', nichtNoetig: 'Brauchen wir nicht' };

const inTagen = (tage) => (tage === 0 ? 'heute' : tage === 1 ? 'morgen' : `in ${tage} Tagen`);

/** Etikett zum Stand eines Bedarfs */
export function standEtikett(stand) {
  const [symbol, text, farbe] = STAND[stand];
  return h('span', { class: `etikett stufe-${farbe}` }, h('span', { 'aria-hidden': 'true' }, `${symbol} `), text);
}

/** Name des Datums, passend zur Art */
export function datumsName(datumsart, bedarf) {
  if (datumsart === 'verfall') return bedarf.art === 'geraet' ? 'Austauschdatum' : 'Verfallsdatum';
  return datumsart === 'verbrauch' ? 'Zu verbrauchen bis' : 'MHD';
}

/** Verständlicher Text zu einer Meldung aus rechnen.js */
export function meldungText(m, p, bedarf) {
  if (m.was === 'ohne') return 'ohne Datum';
  if (m.was === 'pruefung') {
    if (!m.datum) return `noch nie geprüft: ${bedarf.pruefaufgabe}`;
    if (m.stufe === 'abgelaufen') return `Prüfung überfällig seit ${formatDatum(m.datum)}: ${bedarf.pruefaufgabe}`;
    return `nächste Prüfung ${m.stufe === 'bald' ? inTagen(m.tage) : formatDatum(m.datum)}`;
  }
  const geprueft = p.datumsart === 'mhd' && p.gutBis;
  const name = geprueft ? 'Geprüft, gut bis' : datumsName(p.datumsart, bedarf);
  const text = `${name} ${formatDatum(m.datum)}`;
  if (m.stufe === 'abgelaufen') return `${text}: bitte ${NACH_ABLAUF[p.datumsart]}`;
  return m.stufe === 'gut' ? text : `${text} (${inTagen(m.tage)})`;
}

/** Ampel-Etikett: immer Symbol und Text, nie nur Farbe */
export const etikett = (m, p, bedarf) => h('span', { class: `etikett stufe-${m.stufe}` },
  h('span', { 'aria-hidden': 'true' }, `${SYMBOL[m.stufe]} `), meldungText(m, p, bedarf));

/** Was in einer Packung ist: „500 g“, „20 Tabletten (400 mg)“ (oder null) */
export function packungText(p, bedarf) {
  if (!istZaehlbar(bedarf.einheit)) return formatInhalt(p.inhalt, bedarf.einheit);
  const teile = [p.packungsinhalt ? formatPackungsinhalt(p.packungsinhalt) : p.inhalt !== 1 && formatMenge(p.inhalt, bedarf.einheit), p.staerke && `(${p.staerke})`].filter(Boolean);
  return teile.length ? teile.join(' ') : null;
}

/** „6 × 500 g = 3 kg“, „2 Packungen à 20 Tabletten (400 mg) = 40 Tabletten“ oder einfach „3 Stück“ */
export function mengenText(p, bedarf) {
  if (MERKPOSTEN_IDS.includes(bedarf.id)) return p.reichtTage ? `reicht für ${mehrzahl(p.reichtTage, 'Tag', 'Tage')}` : 'vorhanden';
  const innen = packungText(p, bedarf);
  if (!istZaehlbar(bedarf.einheit) || p.inhalt !== 1) {
    return p.anzahl === 1 ? innen : `${formatZahl(p.anzahl)} × ${innen} = ${formatInhalt(menge(p), bedarf.einheit)}`;
  }
  const packungen = formatMenge(p.anzahl, bedarf.einheit);
  if (!p.packungsinhalt) return innen ? `${packungen} ${innen}` : packungen;
  const summe = p.anzahl > 1 ? ` = ${formatPackungsinhalt({ ...p.packungsinhalt, menge: Math.round(p.packungsinhalt.menge * p.anzahl * 1000) / 1000 })}` : '';
  return `${packungen} à ${innen}${summe}`;
}

/** Bestand gegen Soll: „4 kg von 16 kg erfasst“, bei Dauermedikamenten „reicht für 6 von 10 Tagen“ */
export function bestandText(bedarf, posten, haushalt, heute) {
  const tage = tageAbdeckung(bedarf, posten, heute);
  if (tage !== null) return `reicht für ${tage} von ${haushalt.zieltage} Tagen`;
  const { vorhanden } = bestand(bedarf, posten, heute);
  if (MERKPOSTEN_IDS.includes(bedarf.id)) return vorhanden > 0 ? 'vorhanden' : 'noch nichts erfasst';
  return `${formatMenge(vorhanden, bedarf.einheit)} von ${formatMenge(sollmenge(bedarf, haushalt), bedarf.einheit)} erfasst`;
}

/** Text zu einer Lücke aus luecken() */
export const fehltText = ({ bedarf, fehlt, tage }, haushalt) => (tage !== null ? `fehlt für ${mehrzahl(haushalt.zieltage - tage, 'Tag', 'Tage')}`
  : MERKPOSTEN_IDS.includes(bedarf.id) ? 'fehlt' : `fehlt ${formatMenge(fehlt, bedarf.einheit)}`);

/** „dazu 2 kg über MHD, bitte prüfen“ (oder null) */
export function abgelaufenText(b, bedarf) {
  const teile = [
    b.ueberMhd > 0 && `dazu ${formatMenge(b.ueberMhd, bedarf.einheit)} über MHD, bitte prüfen`,
    b.abgelaufen > 0 && `dazu ${formatMenge(b.abgelaufen, bedarf.einheit)} abgelaufen, zählt nicht`,
  ].filter(Boolean);
  return teile.length ? teile.join(' · ') : null;
}

export const sortierteOrte = (lagerorte) => lagerorte.filter(istAktiv).sort((a, b) => a.reihenfolge - b.reihenfolge);
export const ortsName = (id, lagerorte) => lagerorte.find((o) => o.id === id && istAktiv(o))?.name ?? 'ohne Ort';

/** Speichert, zeichnet neu und bietet „Rückgängig“ an */
export async function speichereMitRueckgaengig(text, schritte) {
  const vorher = await fuehreAus(schritte);
  datenGeaendert();
  toast(text, async () => {
    await macheRueckgaengig(vorher);
    datenGeaendert();
  });
}

/** Wie oben, für Knöpfe außerhalb von Dialogen: Fehler erscheinen als Meldung */
export const beiKlick = (aktion) => async () => {
  try { await aktion(); } catch (err) { toast(err?.message ?? String(err)); }
};
