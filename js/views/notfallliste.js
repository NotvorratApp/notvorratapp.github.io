// Notfallliste: Vorschau des A4-Blatts und Druck. Funktioniert ohne Internet.

import { ladeAlles } from '../db.js';
import { h } from '../dom.js';
import { formatDatum, formatMenge, heuteIso } from '../format.js';
import { NOTRUFNUMMERN, erzeugeNotfallliste, schritteNachDruck } from '../notfallliste.js';
import { sollmenge } from '../rechnen.js';
import { MERKPOSTEN_IDS, NOTFALLLISTE_POSTEN_ID, SICHERHEITSHINWEISE } from '../startdaten.js';
import { frage } from '../ui.js';
import { beiKlick, datumsName, formatTage, mehrzahl, mengenText, speichereMitRueckgaengig } from './bausteine.js';

const LEERE_ZEILEN = 8;

export async function zeigeNotfallliste() {
  const daten = await ladeAlles();
  const heute = heuteIso();
  return [
    h('div', { class: 'nicht-drucken' },
      h('a', { class: 'zurueck', href: '#uebersicht' }, '‹ Übersicht'),
      h('h1', {}, 'Notfallliste'),
      h('p', {}, 'Für den Fall, dass die Handys leer sind. Auf dem Handy könnt ihr im Druckfenster auch „Als PDF speichern“ wählen.'),
      h('p', { class: 'leise' }, 'Notizen und Bargeld stehen nicht auf dem Blatt, falls es offen aushängt.'),
      h('button', { type: 'button', class: 'knopf knopf-primaer', onclick: beiKlick(drucke) }, 'Jetzt drucken')),
    blatt(daten, heute),
  ];
}

async function drucke() {
  window.print();
  // Der Browser verrät nicht, ob wirklich gedruckt wurde
  if (!await frage({ titel: 'Hat der Ausdruck geklappt?', text: 'Bei „Ja“ erinnert euch die App nach 6 Monaten an einen neuen Ausdruck.', jaText: 'Ja', neinText: 'Nein' })) return;
  await speichereMitRueckgaengig('Notfallliste: heute gedruckt.', schritteNachDruck(await ladeAlles(), heuteIso(), NOTFALLLISTE_POSTEN_ID));
}

function datumText({ posten: p, bedarf: b, datum, nachAblauf, pruefungUeberfaellig }) {
  const teile = [];
  if (datum) teile.push(`${p.datumsart === 'mhd' && p.gutBis ? 'geprüft, gut bis' : datumsName(p.datumsart, b)} ${formatDatum(datum)}`);
  if (nachAblauf) teile.push(h('strong', {}, `abgelaufen: ${nachAblauf}`));
  if (pruefungUeberfaellig) teile.push(h('strong', {}, `Prüfung überfällig: ${b.pruefaufgabe}`));
  return teile.map((t, i) => [i > 0 && ', ', t]);
}

function blatt(daten, heute) {
  const { reichweiten: { wasser, schwaechste }, gruppen } = erzeugeNotfallliste(daten, heute);
  const { haushalt } = daten;
  return h('article', { class: 'blatt' },
    h('header', {}, h('h2', {}, 'Notfallliste'), h('span', {}, `Gedruckt am ${formatDatum(heute)}`)),
    h('p', {}, `Für ${mehrzahl(haushalt.personen, 'Person', 'Personen')}. `,
      wasser && h('span', {}, 'Wasser reicht ', h('strong', {}, `${formatTage(wasser.tage)} Tage`), ` (${formatMenge(sollmenge(wasser.bedarf, { ...haushalt, zieltage: 1 }), wasser.bedarf.einheit)} am Tag). `),
      schwaechste && h('span', {}, `Knappstes Essen: ${schwaechste.bedarf.name}, `, h('strong', {}, `${formatTage(schwaechste.tage)} Tage`), '.')),
    h('section', { class: 'blatt-warnung' }, h('h3', {}, '⚠ Sicherheitshinweise'), h('ol', {}, SICHERHEITSHINWEISE.map((t) => h('li', {}, t)))),
    h('section', {}, h('h3', {}, 'Wichtige Telefonnummern'),
      h('div', { class: 'blatt-nummern' },
        NOTRUFNUMMERN.map(([name, nummer]) => h('div', {}, h('span', {}, name), h('strong', {}, nummer))),
        Array.from({ length: LEERE_ZEILEN }, () => h('div', { class: 'leer' })))),
    h('section', {}, h('h3', {}, 'Was ist wo?'),
      !gruppen.length && h('p', {}, 'Noch nichts erfasst.'),
      gruppen.map((g) => h('table', {},
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, g.ort), h('th', { scope: 'col' }, 'Menge'), h('th', { scope: 'col' }, 'Datum'))),
        h('tbody', {}, g.zeilen.map((z) => h('tr', {},
          h('td', {}, z.posten.bezeichnung),
          h('td', {}, MERKPOSTEN_IDS.includes(z.bedarf.id) ? 'vorhanden' : mengenText(z.posten, z.bedarf)),
          h('td', {}, datumText(z))))))),
      h('p', { class: 'blatt-klein' }, 'Zuerst verbrauchen, was in der Liste oben steht. MHD vorbei: prüfen, oft noch gut. „Zu verbrauchen bis“ vorbei: entsorgen. Aufgeblähte oder undichte Dosen nicht öffnen und nicht probieren.')));
}
