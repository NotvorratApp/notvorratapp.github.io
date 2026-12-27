// Lagerorte: anlegen, umbenennen, sortieren, in den Papierkorb legen.

import { fuehreAus, ladeAlles } from '../db.js';
import { h } from '../dom.js';
import { istAktiv } from '../rechnen.js';
import { datenGeaendert, dialog, eingabe, toast } from '../ui.js';
import { beiKlick, mehrzahl, sortierteOrte, speichereMitRueckgaengig } from './bausteine.js';

export async function zeigeLagerorte() {
  const { lagerorte, posten } = await ladeAlles();
  const orte = sortierteOrte(lagerorte);
  const anzahl = (o) => posten.filter((p) => istAktiv(p) && p.lagerortId === o.id).length;

  const schiebe = (i, richtung) => beiKlick(async () => {
    const neu = [...orte];
    [neu[i], neu[i + richtung]] = [neu[i + richtung], neu[i]];
    await fuehreAus(neu.map((o, n) => ({ sammlung: 'lagerorte', id: o.id, felder: { reihenfolge: n + 1 }, reihe: o.reihenfolge !== n + 1 })).filter((s) => s.reihe));
    datenGeaendert();
  });

  function bearbeite(ort = null) {
    const name = eingabe({ label: 'Name', value: ort?.name ?? '', maxlength: 40 });
    dialog({
      titel: ort ? 'Lagerort ändern' : 'Neuer Lagerort',
      inhalt: [name.feld],
      async onSpeichern() {
        const text = name.input.value.trim();
        if (!text) throw new Error('Bitte einen Namen eingeben.');
        if (orte.some((o) => o.id !== ort?.id && o.name.toLocaleLowerCase('de') === text.toLocaleLowerCase('de'))) throw new Error('Diesen Lagerort gibt es schon.');
        await fuehreAus([ort ? { sammlung: 'lagerorte', id: ort.id, felder: { name: text }, stand: ort.geaendertAm }
          : { sammlung: 'lagerorte', neu: { id: crypto.randomUUID(), name: text, reihenfolge: Math.max(0, ...orte.map((o) => o.reihenfolge)) + 1 } }]);
        datenGeaendert();
        toast('Gespeichert.');
      },
      weitere: ort ? [{
        text: 'In den Papierkorb',
        async onclick(dlg) {
          if (anzahl(ort)) throw new Error(`Hier ${anzahl(ort) === 1 ? 'liegt' : 'liegen'} noch ${anzahl(ort)} Posten. Bitte zuerst einem anderen Ort zuordnen.`);
          await speichereMitRueckgaengig(`${ort.name}: im Papierkorb.`, [{ sammlung: 'lagerorte', id: ort.id, felder: { geloeschtAm: new Date().toISOString() } }]);
          dlg.close();
        },
      }] : [],
    });
  }

  return [
    h('a', { class: 'zurueck', href: '#einstellungen' }, '‹ Einstellungen'),
    h('h1', {}, 'Lagerorte'),
    h('ul', { class: 'liste karte' }, orte.map((o, i) => h('li', { class: 'zeile' },
      h('button', { type: 'button', class: 'zeile-knopf zeile-text', onclick: () => bearbeite(o) }, h('strong', {}, o.name), h('small', {}, mehrzahl(anzahl(o), 'Posten', 'Posten'))),
      h('span', { class: 'pfeile' },
        h('button', { type: 'button', class: 'icon-knopf', 'aria-label': `${o.name} nach oben`, disabled: i === 0, onclick: schiebe(i, -1) }, '▲'),
        h('button', { type: 'button', class: 'icon-knopf', 'aria-label': `${o.name} nach unten`, disabled: i === orte.length - 1, onclick: schiebe(i, 1) }, '▼'))))),
    h('button', { type: 'button', class: 'knopf knopf-primaer', onclick: () => bearbeite() }, 'Lagerort anlegen'),
  ];
}
