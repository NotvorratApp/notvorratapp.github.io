// Bestandsaufnahme: geht alle noch offenen Einträge der Bedarfsliste einzeln durch.
// Jede Antwort wird sofort gespeichert, deshalb kann man jederzeit unterbrechen.

import { ladeAlles } from '../db.js';
import { h } from '../dom.js';
import { formatMenge, heuteIso } from '../format.js';
import { bestand, istAktiv, sollmenge } from '../rechnen.js';
import { PRIORITAET, beiKlick, mehrzahl, speichereMitRueckgaengig } from './bausteine.js';
import { erfassePosten } from './posten-dialoge.js';

// Mit „Später“ zurückgestellt, nur solange die App offen ist; gespeichert bleibt „offen“
const spaeter = new Set();

export async function zeigeBestandsaufnahme() {
  const { haushalt, bedarf, posten } = await ladeAlles();
  const aktive = bedarf.filter(istAktiv).sort((a, b) => a.reihenfolge - b.reihenfolge);
  const offen = aktive.filter((b) => b.entscheidung === 'offen');
  const b = offen.find((x) => !spaeter.has(x.id));
  const kopf = [
    h('a', { class: 'zurueck', href: '#uebersicht' }, '‹ Übersicht'),
    h('h1', {}, 'Bestandsaufnahme'),
    h('progress', { max: aktive.length, value: aktive.length - offen.length, 'aria-label': 'Fortschritt' }),
    h('p', { class: 'leise' }, `${aktive.length - offen.length} von ${aktive.length} geklärt`),
  ];
  const neuZeichnen = () => window.dispatchEvent(new Event('daten-geaendert'));

  if (!offen.length) return [...kopf, h('section', { class: 'karte' }, h('p', {}, '✓ Alles durchgegangen.'), h('a', { class: 'knopf knopf-primaer', href: '#beschaffen' }, 'Was fehlt noch?'))];
  if (!b) {
    return [...kopf, h('section', { class: 'karte' },
      h('p', {}, `${mehrzahl(offen.length, 'Eintrag ist', 'Einträge sind')} zurückgestellt.`),
      h('button', { type: 'button', class: 'knopf knopf-primaer', onclick: () => { spaeter.clear(); neuZeichnen(); } }, 'Jetzt durchgehen'))];
  }

  const entscheide = (text, entscheidung) => beiKlick(() => speichereMitRueckgaengig(`${b.name}: ${text}`, [{ sammlung: 'bedarf', id: b.id, felder: { entscheidung } }]));
  const da = bestand(b, posten, heuteIso()).vorhanden;
  return [...kopf, h('section', { class: 'karte' },
    h('p', { class: 'leise' }, `${b.bereich} · ${b.prioritaet} ${PRIORITAET[b.prioritaet]} · Quelle: ${b.quelle}`),
    h('h2', { class: 'frage' }, b.name),
    h('p', {}, h('strong', {}, `Soll: ${formatMenge(sollmenge(b, haushalt), b.einheit)}`), da > 0 && ` · schon erfasst: ${formatMenge(da, b.einheit)}`),
    b.hinweis && h('p', {}, b.hinweis),
    b.notiz && h('p', { class: 'leise' }, `Notiz: ${b.notiz}`),
    h('div', { class: 'aktionen' },
      h('button', { type: 'button', class: 'knopf knopf-primaer', onclick: beiKlick(() => erfassePosten({ vorgabe: { bedarfId: b.id } })) }, 'Haben wir'),
      h('button', { type: 'button', class: 'knopf', onclick: entscheide('fehlt, steht unter Beschaffen.', 'gewollt') }, 'Fehlt'),
      h('button', { type: 'button', class: 'knopf', onclick: entscheide('nicht nötig.', 'nichtNoetig') }, 'Brauchen wir nicht'),
      h('button', { type: 'button', class: 'knopf', onclick: () => { spaeter.add(b.id); neuZeichnen(); } }, 'Später')))];
}
