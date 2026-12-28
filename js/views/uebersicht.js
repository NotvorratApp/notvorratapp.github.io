// Übersicht: Reichweite, „Zu erledigen“, wichtigste Lücken, Bestandsaufnahme, Sicherheitshinweise.

import { ladeAlles } from '../db.js';
import { h } from '../dom.js';
import { heuteIso } from '../format.js';
import { STUFEN, istAktiv, luecken, postenMeldungen, reichweiten } from '../rechnen.js';
import { SICHERHEITSHINWEISE } from '../startdaten.js';
import { abgleichZeile } from './abgleich-ui.js';
import { springeZu } from './beschaffen.js';
import { PRIORITAET, beiKlick, etikett, fehltText, formatTage, mehrzahl, ortsName } from './bausteine.js';
import { zeigePosten } from './posten-dialoge.js';

const kachel = (titel, gruppe, ziel) => h('div', { class: 'kachel' },
  h('span', {}, titel),
  h('strong', { class: 'kachel-zahl' }, `${formatTage(gruppe.tage)} Tage`),
  h('small', {}, gruppe.tage >= ziel ? `✓ Ziel ${ziel} Tage erreicht` : `von ${ziel} Tagen`));

export async function zeigeUebersicht() {
  const { haushalt, bedarf, posten, lagerorte } = await ladeAlles();
  const heute = heuteIso();
  const zuBedarf = new Map(bedarf.map((b) => [b.id, b]));
  const { wasser, schwaechste } = reichweiten(bedarf, posten, haushalt, heute);

  const faellig = posten.filter(istAktiv).flatMap((p) => postenMeldungen(p, zuBedarf.get(p.bedarfId), haushalt.vorwarnung, heute)
    .filter((m) => m.stufe === 'abgelaufen' || m.stufe === 'bald').map((m) => ({ p, m })))
    .sort((a, b) => STUFEN.indexOf(a.m.stufe) - STUFEN.indexOf(b.m.stufe) || (a.m.tage ?? 0) - (b.m.tage ?? 0));
  const alleLuecken = luecken(bedarf, posten, haushalt, heute);
  const offen = bedarf.filter((b) => istAktiv(b) && b.entscheidung === 'offen').length;

  return [
    h('h1', {}, 'Übersicht'),
    h('section', { class: 'karte' },
      h('h2', {}, `So lange reicht es für ${mehrzahl(haushalt.personen, 'Person', 'Personen')}`),
      h('div', { class: 'kacheln' },
        wasser && kachel('Wasser', wasser, haushalt.zieltage),
        schwaechste && kachel(`Knappstes Essen: ${schwaechste.bedarf.name}`, schwaechste, haushalt.zieltage)),
      !wasser && !schwaechste && h('p', { class: 'leise' }, 'Wasser und Lebensmittel sind als „Brauchen wir nicht“ markiert.')),
    offen > 0 && h('section', { class: 'karte' },
      h('h2', {}, 'Bestandsaufnahme'),
      h('p', {}, `${mehrzahl(offen, 'Eintrag ist', 'Einträge sind')} noch nicht geprüft. Du kannst jederzeit unterbrechen.`),
      h('a', { class: 'knopf knopf-primaer', href: '#uebersicht/bestandsaufnahme' }, 'Bestandsaufnahme fortsetzen')),
    h('section', { class: 'karte' },
      h('h2', {}, `Zu erledigen (${faellig.length})`),
      !faellig.length && h('p', {}, '✓ Nichts zu tun.'),
      h('ul', { class: 'liste' },
        faellig.map(({ p, m }) => h('li', {}, h('button', { type: 'button', class: 'zeile zeile-knopf', onclick: beiKlick(() => zeigePosten(p.id)) },
          h('span', { class: 'zeile-text' }, h('strong', {}, p.bezeichnung), etikett(m, p, zuBedarf.get(p.bedarfId)), h('small', {}, ortsName(p.lagerortId, lagerorte)))))))),
    h('section', { class: 'karte' },
      h('h2', {}, `Wichtigste Lücken (${alleLuecken.length})`),
      !alleLuecken.length && h('p', {}, '✓ Alles da.'),
      h('ul', { class: 'liste' }, alleLuecken.slice(0, 5).map((l) => h('li', {}, h('button', { type: 'button', class: 'zeile zeile-knopf', onclick: () => springeZu(l.bedarf.id) },
        h('span', { class: 'zeile-text' }, h('strong', {}, l.bedarf.name), h('small', {}, `${l.bedarf.prioritaet} ${PRIORITAET[l.bedarf.prioritaet]}`)),
        h('span', { class: 'zeile-wert' }, `${fehltText(l, haushalt)} ›`))))),
      alleLuecken.length > 0 && h('a', { class: 'knopf', href: '#beschaffen' }, 'Alle Lücken ansehen')),
    h('section', { class: 'karte' },
      h('h2', {}, 'Notfallliste auf Papier'),
      h('p', {}, 'Euer Bestand, Sicherheitshinweise und Platz für Telefonnummern auf A4.'),
      h('a', { class: 'knopf', href: '#uebersicht/notfallliste' }, 'Notfallliste drucken')),
    h('section', { class: 'karte karte-warnung' },
      h('h2', {}, '⚠ Sicherheitshinweise'),
      h('ol', {}, SICHERHEITSHINWEISE.map((t) => h('li', {}, t)))),
    abgleichZeile(),
  ].filter(Boolean);
}
