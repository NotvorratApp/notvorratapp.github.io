// Papierkorb: wiederherstellen oder nach Rückfrage endgültig löschen. Nichts verschwindet von selbst.

import { ladeAlles, loescheEndgueltig } from '../db.js';
import { h } from '../dom.js';
import { formatDatum } from '../format.js';
import { istAktiv } from '../rechnen.js';
import { datenGeaendert, frage, toast } from '../ui.js';
import { beiKlick, mehrzahl, mengenText, speichereMitRueckgaengig } from './bausteine.js';

const ART = { posten: 'Posten', bedarf: 'Bedarfseintrag', lagerorte: 'Lagerort' };

export async function zeigePapierkorb() {
  const daten = await ladeAlles();
  const zuBedarf = new Map(daten.bedarf.map((b) => [b.id, b]));
  const eintraege = Object.keys(ART).flatMap((sammlung) => daten[sammlung].filter((d) => !istAktiv(d)).map((d) => ({ sammlung, d })))
    .sort((a, b) => (a.d.geloeschtAm < b.d.geloeschtAm ? 1 : -1));
  const name = ({ sammlung, d }) => (sammlung === 'posten' ? d.bezeichnung : d.name);

  // Ein Bedarfseintrag nimmt seine Posten mit (sie liegen dann alle schon im Papierkorb)
  const mitAnhang = ({ sammlung, d }) => [{ sammlung, id: d.id },
    ...(sammlung === 'bedarf' ? daten.posten.filter((p) => p.bedarfId === d.id).map((p) => ({ sammlung: 'posten', id: p.id })) : [])];
  const eindeutig = (liste) => [...new Map(liste.map((x) => [x.id, x])).values()];

  async function loesche(liste, titel) {
    const ziele = eindeutig(liste.flatMap(mitAnhang));
    const mehr = ziele.length > liste.length ? ` Dazu ${mehrzahl(ziele.length - liste.length, 'gehörender Posten', 'gehörende Posten')} aus dem Papierkorb.` : '';
    if (!await frage({ titel, text: `${liste.length === 1 ? `„${name(liste[0])}“` : `${liste.length} Einträge`} endgültig löschen?${mehr} Das lässt sich nicht rückgängig machen.`, jaText: 'Endgültig löschen', gefahr: true })) return;
    await loescheEndgueltig(ziele);
    datenGeaendert();
    toast('Endgültig gelöscht.');
  }

  async function holeZurueck({ sammlung, d }) {
    const schritte = [{ sammlung, id: d.id, felder: { geloeschtAm: null } }];
    const b = sammlung === 'posten' && zuBedarf.get(d.bedarfId);
    if (b && !istAktiv(b)) schritte.push({ sammlung: 'bedarf', id: b.id, felder: { geloeschtAm: null } });
    await speichereMitRueckgaengig(`${name({ sammlung, d })}: wiederhergestellt.`, schritte);
  }

  return [
    h('a', { class: 'zurueck', href: '#einstellungen' }, '‹ Einstellungen'),
    h('h1', {}, 'Papierkorb'),
    h('p', { class: 'leise' }, 'Alles bleibt hier, bis du es selbst endgültig löschst.'),
    eintraege.length ? h('ul', { class: 'liste karte' }, eintraege.map((e) => h('li', { class: 'eintrag' },
      h('div', { class: 'zeile-text' }, h('strong', {}, name(e)),
        h('small', {}, [ART[e.sammlung], e.sammlung === 'posten' && mengenText(e.d, zuBedarf.get(e.d.bedarfId)), `gelöscht am ${formatDatum(e.d.geloeschtAm)}`].filter(Boolean).join(' · '))),
      h('div', { class: 'aktionen' },
        h('button', { type: 'button', class: 'knopf', onclick: beiKlick(() => holeZurueck(e)) }, 'Wiederherstellen'),
        h('button', { type: 'button', class: 'knopf', onclick: beiKlick(() => loesche([e], 'Endgültig löschen')) }, 'Endgültig löschen')))))
      : h('p', { class: 'karte' }, 'Der Papierkorb ist leer.'),
    eintraege.length > 1 && h('button', { type: 'button', class: 'knopf', onclick: beiKlick(() => loesche(eintraege, 'Papierkorb leeren')) }, 'Papierkorb leeren'),
  ].filter(Boolean);
}
