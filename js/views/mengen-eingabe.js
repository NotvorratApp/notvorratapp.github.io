// Eingabe von Menge und Packungsangaben, gemeinsam für das Formular und die Bestandsaufnahme.
//
// Je nach Bedarf: kg/l        → Anzahl × Inhalt, wahlweise in g/kg oder ml/l
//                 Packung     → Anzahl, dazu freiwillig Inhalt (20 Tabletten) und bei Arznei die Wirkstärke
//                 Stück usw.  → Anzahl (im Formular auch Inhalt je Packung)
//                 Dauermedikamente → nur „reicht für … Tage“ · Bargeld → keine Angaben

import { h } from '../dom.js';
import { PACKUNGSEINHEITEN, formatInhalt, formatMenge, formatPackungsinhalt, formatZahl, istZaehlbar, parseZahl } from '../format.js';
import { BARGELD_ID, DAUERMEDIKAMENTE_ID } from '../startdaten.js';
import { eingabe } from '../ui.js';

const KLEIN = { kg: 'g', l: 'ml' };
const runde = (zahl) => Math.round(zahl * 1000) / 1000;

/** kurz = Fassung für die Karte der Bestandsaufnahme */
export function mengenEingabe({ kurz = false } = {}) {
  let b = null;
  const anzahl = eingabe({ label: 'Anzahl Packungen', inputmode: 'numeric' });
  const inhalt = eingabe({ label: 'Inhalt je Packung', inputmode: 'decimal' });
  const einheit = h('select', { 'aria-label': 'Einheit' });
  const packung = eingabe({ label: 'Inhalt je Packung', inputmode: 'decimal', placeholder: 'freiwillig' });
  const packungEinheit = h('select', { 'aria-label': 'Einheit des Inhalts' });
  const staerke = eingabe({ label: 'Wirkstärke', maxlength: 40, placeholder: 'freiwillig, z. B. 400 mg oder 40 mg/ml' });
  const tage = eingabe({ label: 'Reicht für … Tage', inputmode: 'numeric', hilfe: 'Leer lassen heißt: reicht für alle Zieltage. Bitte kein Mittel und keinen Namen eintragen.' });
  const summe = h('p', { class: 'hinweis' });
  inhalt.input.after(einheit);
  packung.input.after(packungEinheit);
  for (const f of [inhalt, packung]) f.feld.classList.add('mit-einheit');
  const element = h('div', { class: 'mengen' }, h('div', { class: 'feld-paar' }, anzahl.feld, inhalt.feld, packung.feld), staerke.feld, tage.feld, summe);

  const messbar = () => Boolean(b) && !istZaehlbar(b.einheit);
  const inPackungen = () => b?.einheit === 'Packung';
  const merkposten = () => [BARGELD_ID, DAUERMEDIKAMENTE_ID].includes(b?.id);
  const fuelle = (select, werte, wert) => { select.replaceChildren(...werte.map((w) => h('option', { value: w }, w))); select.value = werte.includes(wert) ? wert : werte[0]; };

  function lies() {
    const leer = { anzahl: 1, inhalt: 1, packungsinhalt: null, staerke: '', reichtTage: null };
    if (b.id === DAUERMEDIKAMENTE_ID) return { ...leer, reichtTage: tage.input.value.trim() ? parseZahl(tage.input.value, { feld: 'Reicht für … Tage', min: 1, max: 3650, ganz: true }) : null };
    if (merkposten()) return leer;
    const n = parseZahl(anzahl.input.value, { feld: 'Anzahl', min: 1, max: 10000, ganz: true });
    if (inPackungen()) {
      return {
        ...leer, anzahl: n,
        packungsinhalt: packung.input.value.trim() ? { menge: parseZahl(packung.input.value, { feld: 'Inhalt je Packung' }), einheit: packungEinheit.value } : null,
        staerke: b.art === 'arznei' ? staerke.input.value.trim() : '',
      };
    }
    if (!messbar()) return { ...leer, anzahl: n, inhalt: kurz ? 1 : parseZahl(inhalt.input.value, { feld: 'Inhalt je Packung', ganz: true, min: 1 }) };
    const klein = einheit.value === KLEIN[b.einheit];
    const wert = runde(parseZahl(inhalt.input.value, { feld: 'Inhalt je Packung' }) / (klein ? 1000 : 1));
    if (wert < 0.001) throw new Error(`Inhalt je Packung: Mindestens 1 ${KLEIN[b.einheit]}.`);
    return { ...leer, anzahl: n, inhalt: wert };
  }

  function rechne() {
    summe.hidden = !b || merkposten() || (inPackungen() && !packung.input.value.trim()) || (kurz && !messbar() && !inPackungen());
    if (summe.hidden) return;
    let text = '–';
    try {
      const w = lies();
      text = w.packungsinhalt ? formatPackungsinhalt({ ...w.packungsinhalt, menge: runde(w.packungsinhalt.menge * w.anzahl) })
        : messbar() ? formatInhalt(runde(w.anzahl * w.inhalt), b.einheit) : formatMenge(runde(w.anzahl * w.inhalt), b.einheit);
    } catch { /* noch unvollständig */ }
    summe.textContent = `Zusammen: ${text}`;
  }

  /** Bedarf wechseln und Felder füllen. werte = Felder eines Postens (oder leer) */
  function setze(bedarf, werte = {}) {
    b = bedarf ?? null;
    let n = werte.anzahl ?? 1;
    // Früher ließ sich bei „Packung“ eine Zahl je Packung eintragen: als Anzahl zeigen
    if (inPackungen()) n *= werte.inhalt ?? 1;
    anzahl.input.value = formatZahl(n);
    const klein = messbar() ? KLEIN[b.einheit] : null;
    if (klein) fuelle(einheit, [klein, b.einheit], werte.inhalt ? (werte.inhalt < 1 ? klein : b.einheit) : (b.einheit === 'kg' && b.bereich === 'Lebensmittel' ? klein : b.einheit));
    inhalt.input.value = !messbar() ? formatZahl(werte.inhalt ?? 1) : !werte.inhalt ? '' : formatZahl(einheit.value === klein ? runde(werte.inhalt * 1000) : werte.inhalt);
    fuelle(packungEinheit, PACKUNGSEINHEITEN.filter((e) => b?.art === 'arznei' || !['Tabletten', 'Kapseln', 'Zäpfchen'].includes(e)),
      werte.packungsinhalt?.einheit ?? (b?.art === 'arznei' ? 'Tabletten' : b?.art === 'verbrauch' ? 'g' : 'Stück'));
    packung.input.value = werte.packungsinhalt ? formatZahl(werte.packungsinhalt.menge) : '';
    staerke.input.value = werte.staerke ?? '';
    tage.input.value = werte.reichtTage ?? '';

    anzahl.feld.hidden = merkposten();
    anzahl.feld.querySelector('label').textContent = kurz && b && !messbar() && !inPackungen() ? `Anzahl (${b.einheit})` : 'Anzahl Packungen';
    inhalt.feld.hidden = merkposten() || inPackungen() || (kurz && !messbar());
    inhalt.feld.querySelector('label').textContent = b && !messbar() ? `Inhalt je Packung (${b.einheit})` : 'Inhalt je Packung';
    einheit.hidden = !messbar();
    packung.feld.hidden = !inPackungen();
    staerke.feld.hidden = !inPackungen() || b.art !== 'arznei';
    tage.feld.hidden = b?.id !== DAUERMEDIKAMENTE_ID;
    rechne();
  }

  element.addEventListener('input', rechne);
  element.addEventListener('change', rechne);
  return { element, setze, lies };
}
