// Bestandsaufnahme: blättert durch alle Einträge der Bedarfsliste, beginnend beim ersten offenen.
// Jede Antwort wird sofort gespeichert, deshalb kann man jederzeit unterbrechen.

import { ladeAlles } from '../db.js';
import { h } from '../dom.js';
import { formatMenge, heuteIso } from '../format.js';
import { bestand, istAktiv, naechsterOffener, sollmenge } from '../rechnen.js';
import { datenGeaendert } from '../ui.js';
import { PRIORITAET, beiKlick, speichereMitRueckgaengig } from './bausteine.js';
import { erfassePosten } from './posten-dialoge.js';

const FERTIG = 'fertig';
let aktuell = null; // ID des gezeigten Eintrags oder FERTIG
let warOffen = null; // ID, wenn der gezeigte Eintrag beim letzten Zeichnen offen war
let beantwortet = null; // zuletzt beantworteter Eintrag; nach „Rückgängig“ geht es dorthin zurück

function geheZu(id) {
  aktuell = id;
  warOffen = null;
  beantwortet = null;
  datenGeaendert(); // neu zeichnen
}

export async function zeigeBestandsaufnahme() {
  const { haushalt, bedarf, posten } = await ladeAlles();
  const liste = bedarf.filter(istAktiv).sort((a, b) => a.reihenfolge - b.reihenfolge);
  const stelle = (id) => liste.findIndex((b) => b.id === id);
  const offenAb = (i) => naechsterOffener(liste, i)?.id ?? FERTIG;

  // Neu geöffnet: beim ersten offenen Eintrag beginnen
  if (!document.querySelector('.blaettern') || (aktuell !== FERTIG && stelle(aktuell) < 0)) {
    aktuell = offenAb(-1);
    beantwortet = null;
  } else if (beantwortet && liste[stelle(beantwortet)]?.entscheidung === 'offen') {
    aktuell = beantwortet;
    beantwortet = null;
  } else if (aktuell !== FERTIG && warOffen === aktuell && liste[stelle(aktuell)].entscheidung !== 'offen') {
    // Gerade beantwortet: weiter zum nächsten offenen
    beantwortet = aktuell;
    aktuell = offenAb(stelle(aktuell));
  }

  const i = aktuell === FERTIG ? liste.length : stelle(aktuell);
  const b = liste[i];
  warOffen = b?.entscheidung === 'offen' ? b.id : null;
  const offene = liste.filter((x) => x.entscheidung === 'offen').length;
  const blaettere = (text, ziel, label) => h('button', { type: 'button', class: 'knopf', 'aria-label': label, disabled: !ziel, onclick: () => geheZu(ziel) }, text);

  const kopf = [
    h('a', { class: 'zurueck', href: '#uebersicht' }, '‹ Übersicht'),
    h('h1', {}, 'Bestandsaufnahme'),
    h('progress', { max: liste.length, value: liste.length - offene, 'aria-label': 'Fortschritt' }),
    h('p', { class: 'leise' }, `${liste.length - offene} von ${liste.length} geprüft`),
    h('div', { class: 'blaettern' },
      blaettere('‹ Zurück', liste[i - 1]?.id, 'Vorheriger Eintrag'),
      h('span', {}, b ? `${i + 1} / ${liste.length}` : 'Ende'),
      blaettere('Weiter ›', b && (liste[i + 1]?.id ?? (offene ? null : FERTIG)), 'Nächster Eintrag')),
  ];
  if (!b) return [...kopf, h('section', { class: 'karte' }, h('p', {}, '✓ Alles durchgegangen.'), h('a', { class: 'knopf knopf-primaer', href: '#beschaffen' }, 'Was fehlt noch?'))];

  const entscheide = (text, entscheidung) => beiKlick(() => speichereMitRueckgaengig(`${b.name}: ${text}`, [{ sammlung: 'bedarf', id: b.id, felder: { entscheidung } }]));
  const da = bestand(b, posten, heuteIso()).vorhanden;
  const antwort = b.entscheidung === 'offen' ? 'noch nicht geprüft' : b.entscheidung === 'nichtNoetig' ? 'nicht nötig' : da > 0 ? 'vorhanden' : 'fehlt';
  const naechster = offenAb(i);
  return [...kopf, h('section', { class: 'karte' },
    h('p', { class: 'leise' }, `${b.bereich} · ${b.prioritaet} ${PRIORITAET[b.prioritaet]} · Quelle: ${b.quelle}`),
    h('h2', { class: 'frage' }, b.name),
    h('p', {}, h('strong', {}, `Soll: ${formatMenge(sollmenge(b, haushalt), b.einheit)}`), da > 0 && ` · schon erfasst: ${formatMenge(da, b.einheit)}`),
    h('p', { class: 'hinweis' }, `Stand: ${antwort}`),
    b.hinweis && h('p', {}, b.hinweis),
    b.notiz && h('p', { class: 'leise' }, `Notiz: ${b.notiz}`),
    h('div', { class: 'aktionen' },
      h('button', { type: 'button', class: 'knopf knopf-primaer', onclick: beiKlick(() => erfassePosten({ vorgabe: { bedarfId: b.id } })) }, da > 0 ? 'Weitere erfassen' : 'Haben wir'),
      b.entscheidung !== 'gewollt' && h('button', { type: 'button', class: 'knopf', onclick: entscheide('fehlt, steht unter Beschaffen.', 'gewollt') }, 'Fehlt'),
      b.entscheidung !== 'nichtNoetig' && h('button', { type: 'button', class: 'knopf', onclick: entscheide('nicht nötig.', 'nichtNoetig') }, 'Brauchen wir nicht'),
      b.entscheidung !== 'offen' && naechster !== FERTIG && h('button', { type: 'button', class: 'knopf', onclick: () => geheZu(naechster) }, 'Zum nächsten offenen')))];
}
