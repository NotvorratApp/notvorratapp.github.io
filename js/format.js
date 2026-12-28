// Deutsche Formate für Zahlen, Mengen und Datum. Reine Funktionen ohne Oberfläche.

const zahlFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 });

const MEHRZAHL = { Packung: 'Packungen', Satz: 'Sätze', Rolle: 'Rollen' };

export const EINHEITEN = ['kg', 'l', 'Stück', 'Packung', 'Satz', 'Rolle'];

/** Zählbare Einheiten erlauben nur ganze Zahlen */
export const istZaehlbar = (einheit) => einheit !== 'kg' && einheit !== 'l';

/** 13.2 → "13,2" */
export const formatZahl = (zahl) => zahlFormat.format(zahl);

/** (13.2, "kg") → "13,2 kg"; (2, "Packung") → "2 Packungen" */
export const formatMenge = (menge, einheit) => `${formatZahl(menge)} ${menge === 1 ? einheit : MEHRZAHL[einheit] ?? einheit}`;

/** Kleine Mengen in g oder ml: (0.5, "kg") → "500 g" */
export const formatInhalt = (menge, einheit) => (menge < 1 && ['kg', 'l'].includes(einheit)
  ? `${formatZahl(Math.round(menge * 1000000) / 1000)} ${einheit === 'kg' ? 'g' : 'ml'}` : formatMenge(menge, einheit));

/** Was in einer Packung stecken kann (freiwillige Angabe am Posten) */
export const PACKUNGSEINHEITEN = ['Tabletten', 'Kapseln', 'Zäpfchen', 'Beutel', 'Stück', 'ml', 'g'];
const EINZAHL = { Tabletten: 'Tablette', Kapseln: 'Kapsel' };

/** { menge: 20, einheit: "Tabletten" } → "20 Tabletten" */
export const formatPackungsinhalt = ({ menge, einheit }) => `${formatZahl(menge)} ${menge === 1 ? EINZAHL[einheit] ?? einheit : einheit}`;

/** "2026-12-26…" → "26.12.2026" */
export function formatDatum(iso) {
  const [j, m, t] = iso.slice(0, 10).split('-');
  return `${t}.${m}.${j}`;
}

/** Heutiges Datum am Ort des Nutzers als "JJJJ-MM-TT" */
export function heuteIso(jetzt = new Date()) {
  const zwei = (n) => String(n).padStart(2, '0');
  return `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}`;
}

/**
 * Liest ein Datum: "31.12.2027", "31.12.27", "12.2027", "12/27" oder nur Ziffern (31122027, 122027).
 * Nur Monat und Jahr → letzter Tag des Monats. Leer → null.
 */
export function parseDatum(eingabe, { feld = 'Datum', minJahr = 2020, max = null } = {}) {
  const s = String(eingabe ?? '').trim();
  if (s === '') return null;
  const ungueltig = () => new Error(`${feld}: Bitte als TT.MM.JJJJ oder MM.JJJJ eingeben.`);
  let teile = s.split(/[.,/\s-]+/).filter(Boolean);
  if (teile.length === 1 && /^\d+$/.test(s)) {
    // 6 Ziffern: "122027" = MM JJJJ, "311227" = TT MM JJ (dort kann die Mitte nie 20 sein)
    if (s.length === 8) teile = [s.slice(0, 2), s.slice(2, 4), s.slice(4)];
    else if (s.length === 6) teile = s.slice(2, 4) === '20' ? [s.slice(0, 2), s.slice(2)] : [s.slice(0, 2), s.slice(2, 4), s.slice(4)];
  }
  if (teile.length < 2 || teile.length > 3) throw ungueltig();
  const jahrText = teile.at(-1);
  if (!teile.slice(0, -1).every((t) => /^\d{1,2}$/.test(t)) || !/^(\d{2}|\d{4})$/.test(jahrText)) throw ungueltig();
  const jahr = Number(jahrText) + (jahrText.length === 2 ? 2000 : 0);
  const monat = Number(teile.at(-2));
  if (monat < 1 || monat > 12) throw ungueltig();
  const letzter = new Date(Date.UTC(jahr, monat, 0)).getUTCDate();
  const tag = teile.length === 3 ? Number(teile[0]) : letzter;
  if (tag < 1 || tag > letzter) throw new Error(`${feld}: Diesen Tag gibt es nicht.`);
  if (jahr < minJahr || jahr > 2099) throw new Error(`${feld}: Das Jahr ${jahr} passt nicht.`);
  const iso = `${jahr}-${String(monat).padStart(2, '0')}-${String(tag).padStart(2, '0')}`;
  if (max && iso > max) throw new Error(`${feld}: Das Datum liegt in der Zukunft.`);
  return iso;
}

/**
 * Liest eine Zahl, wie man sie in Deutschland tippt: "0,33", "1.234,5", "1.500".
 * Ein Punkt gilt nur bei Dreiergruppen als Tausenderpunkt ("0.033" bleibt 0,033).
 */
export function parseZahl(eingabe, { feld = 'Menge', min = 0.001, max = 100000, ganz = false } = {}) {
  const s = String(eingabe ?? '').replace(/\s/g, '');
  if (s === '') throw new Error(`${feld}: Bitte eine Zahl eingeben.`);
  let normal;
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(s)) normal = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d+([.,]\d+)?$/.test(s)) normal = s.replace(',', '.');
  else throw new Error(`${feld}: „${eingabe}“ ist keine gültige Zahl.`);
  const zahl = Number(normal);
  if (ganz && !Number.isInteger(zahl)) throw new Error(`${feld}: Bitte eine ganze Zahl eingeben.`);
  if (zahl < min || zahl > max) throw new Error(`${feld}: Erlaubt ist ${formatZahl(min)} bis ${formatZahl(max)}.`);
  if (Math.abs(zahl * 1000 - Math.round(zahl * 1000)) > 1e-6) throw new Error(`${feld}: Höchstens drei Nachkommastellen.`);
  return zahl;
}
