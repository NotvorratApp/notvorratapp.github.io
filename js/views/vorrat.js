// Vorrat: alle Posten nach Ablaufdatum, Bereich, Priorität oder Lagerort, mit Suche und Ampel.

import { ladeAlles } from '../db.js';
import { h } from '../dom.js';
import { heuteIso } from '../format.js';
import { STUFEN, ampel, istAktiv, nachFefo } from '../rechnen.js';
import { BEREICHE } from '../startdaten.js';
import { chips, suchfeld } from '../ui.js';
import { PRIORITAET, STUFE, beiKlick, etikett, mengenText, ortsName, sortierteOrte } from './bausteine.js';
import { zeigePosten } from './posten-dialoge.js';

// Bleibt erhalten, solange die App offen ist
const zustand = { suche: '', nach: 'ablauf' };

export async function zeigeVorrat() {
  const { haushalt, bedarf, posten, lagerorte } = await ladeAlles();
  const heute = heuteIso();
  const zuBedarf = new Map(bedarf.map((b) => [b.id, b]));
  const zeilen = posten.filter(istAktiv).map((p) => {
    const b = zuBedarf.get(p.bedarfId);
    return { p, b, m: ampel(p, b, haushalt.vorwarnung, heute), ort: ortsName(p.lagerortId, lagerorte) };
  }).sort((x, y) => nachFefo(x.p, y.p));

  const liste = h('div', {});
  function zeichne() {
    const wort = zustand.suche.trim().toLocaleLowerCase('de');
    const treffer = zeilen.filter(({ p, b, ort }) => !wort || `${p.bezeichnung} ${b.name} ${ort} ${p.notiz}`.toLocaleLowerCase('de').includes(wort));
    const [schluessel, gruppen] = {
      ablauf: [(z) => z.m.stufe, STUFEN.map((s) => [s, STUFE[s]])],
      bereich: [(z) => z.b.bereich, BEREICHE.map((b) => [b, b])],
      prioritaet: [(z) => z.b.prioritaet, [1, 2, 3].map((p) => [p, `${p} ${PRIORITAET[p]}`])],
      ort: [(z) => z.ort, [...sortierteOrte(lagerorte).map((o) => [o.name, o.name]), ['ohne Ort', 'Ohne Ort']]],
    }[zustand.nach];
    const karten = gruppen.map(([wert, titel]) => [titel, treffer.filter((z) => schluessel(z) === wert)])
      .filter(([, z]) => z.length)
      .map(([titel, z]) => h('section', { class: 'karte' }, h('h2', {}, `${titel} (${z.length})`), h('ul', { class: 'liste' }, z.map(zeile))));
    liste.replaceChildren(...(karten.length ? karten : [h('p', { class: 'karte' }, zeilen.length ? 'Kein passender Posten.' : 'Noch nichts erfasst. Mit „+“ geht es los.')]));
  }
  zeichne();
  return [
    h('h1', {}, 'Vorrat'),
    suchfeld('Vorrat durchsuchen', zustand.suche, (w) => { zustand.suche = w; zeichne(); }),
    chips({ label: 'Sortieren nach', optionen: [['ablauf', 'Ablauf'], ['bereich', 'Bereich'], ['prioritaet', 'Priorität'], ['ort', 'Lagerort']], wert: zustand.nach, beiWahl: (w) => { zustand.nach = w; zeichne(); } }),
    liste,
    h('a', { class: 'knopf', href: '#uebersicht/notfallliste' }, 'Notfallliste drucken'),
  ];
}

const zeile = ({ p, b, m, ort }) => h('li', {}, h('button', { type: 'button', class: 'zeile zeile-knopf', onclick: beiKlick(() => zeigePosten(p.id)) },
  h('span', { class: 'zeile-text' },
    h('strong', {}, p.bezeichnung),
    etikett(m, p, b),
    h('small', {}, [p.bezeichnung !== b.name && b.name, ort].filter(Boolean).join(' · '))),
  h('span', { class: 'zeile-wert' }, mengenText(p, b))));
