// Einstellungen: Haushalt, Vorwarnzeiten, Listen, Sicherung, Papierkorb, Zustand dieses Geräts.

import { aendere, ersetzeDatenstand, ladeAlles, leseDatenstand } from '../db.js';
import { h } from '../dom.js';
import { formatDatum, heuteIso, parseZahl } from '../format.js';
import { DATENMODELL_VERSION } from '../migrationen.js';
import { istAktiv, zaehltMit } from '../rechnen.js';
import { erzeugeSicherung, liesSicherung, vergleicheStaende } from '../sicherung.js';
import { HAUSHALT_ID } from '../startdaten.js';
import { datenGeaendert, dialog, eingabe, toast } from '../ui.js';
import { driveBereich } from './abgleich-ui.js';
import { beiKlick } from './bausteine.js';

const zeile = (text, wert) => h('div', { class: 'zeile' }, h('span', { class: 'zeile-text' }, text), h('span', { class: 'zeile-wert' }, wert));

async function offlineZustand() {
  if (!('caches' in window) || !navigator.serviceWorker?.controller) return 'noch nicht bereit';
  const version = (await caches.keys()).filter((n) => n.startsWith('vorrat-')).map((n) => n.replace('vorrat-', '')).join(', ');
  return `bereit (${version})`;
}

async function speicherSchutz() {
  if (!navigator.storage?.persisted) return 'nicht bekannt';
  return (await navigator.storage.persisted()) ? 'ja' : 'nein';
}

export async function zeigeEinstellungen() {
  const [{ haushalt, bedarf, posten, lagerorte }, offline, schutz] = await Promise.all([ladeAlles(), offlineZustand(), speicherSchutz()]);
  const { baldTage, demnaechstTage, pruefungTage } = haushalt.vorwarnung;
  const imPapierkorb = [...bedarf, ...posten, ...lagerorte].filter((d) => !istAktiv(d)).length;
  return [
    h('h1', {}, 'Einstellungen'),
    h('section', { class: 'karte' },
      h('h2', {}, 'Haushalt'),
      zeile('Personen', haushalt.personen),
      zeile('Zieltage', haushalt.zieltage),
      h('button', { type: 'button', class: 'knopf', onclick: () => bearbeiteHaushalt(haushalt) }, 'Haushalt ändern')),
    h('section', { class: 'karte' },
      h('h2', {}, 'Vorwarnzeiten'),
      zeile('! Bald fällig', `${baldTage} Tage vorher`),
      zeile('◔ Demnächst fällig', `${demnaechstTage} Tage vorher`),
      zeile('! Geräteprüfung', `${pruefungTage} Tage vorher`),
      h('button', { type: 'button', class: 'knopf', onclick: () => bearbeiteVorwarnung(haushalt) }, 'Vorwarnzeiten ändern')),
    h('section', { class: 'karte' },
      h('h2', {}, 'Bedarfsliste'),
      h('p', {}, `${bedarf.filter(zaehltMit).length} Einträge mit Sollmenge, Priorität und Entscheidung.`),
      h('a', { class: 'knopf knopf-primaer', href: '#einstellungen/bedarf' }, 'Bedarfsliste öffnen')),
    h('section', { class: 'karte' },
      h('h2', {}, 'Lagerorte und Papierkorb'),
      h('div', { class: 'aktionen' },
        h('a', { class: 'knopf', href: '#einstellungen/lagerorte' }, `Lagerorte (${lagerorte.filter(istAktiv).length})`),
        h('a', { class: 'knopf', href: '#einstellungen/papierkorb' }, `Papierkorb (${imPapierkorb})`))),
    driveBereich(zeigeVergleich),
    h('section', { class: 'karte' },
      h('h2', {}, 'Sicherung'),
      h('p', {}, 'Speichert alle Daten in eine Datei. Sie ist nicht verschlüsselt: bitte nur an einem privaten Ort ablegen.'),
      h('div', { class: 'aktionen' },
        h('button', { type: 'button', class: 'knopf knopf-primaer', onclick: beiKlick(sichere) }, 'Sicherung speichern'),
        h('button', { type: 'button', class: 'knopf', onclick: waehleSicherung }, 'Sicherung einlesen'))),
    h('section', { class: 'karte' },
      h('h2', {}, 'Dieses Gerät'),
      zeile('Start ohne Internet', offline),
      zeile('Vor automatischem Löschen geschützt', schutz),
      zeile('Datenmodell', `Version ${DATENMODELL_VERSION}`),
      h('p', {}, h('a', { class: 'textlink', href: './datenschutz.html' }, 'Datenschutz')),
      schutz === 'nein' && h('p', { class: 'leise' }, '„Nein“ ist am PC normal. Nach dem Installieren auf dem Handy erlaubt der Browser den Schutz meist von selbst.')),
  ];
}

function bearbeiteHaushalt(haushalt) {
  const personen = eingabe({ label: 'Personen', value: haushalt.personen, inputmode: 'numeric' });
  const tage = eingabe({ label: 'Zieltage', value: haushalt.zieltage, inputmode: 'numeric' });
  const erinnerung = h('p', { class: 'hinweis', hidden: true },
    'Wasser und die sechs Lebensmittelgruppen rechnen sich automatisch um. Feste Mengen wie Schlafsäcke oder Lampen bleiben gleich: bitte in der Bedarfsliste prüfen.');
  personen.input.addEventListener('input', () => { erinnerung.hidden = personen.input.value.trim() === String(haushalt.personen); });
  dialog({
    titel: 'Haushalt',
    inhalt: [personen.feld, tage.feld, erinnerung],
    async onSpeichern() {
      await aendere('haushalt', HAUSHALT_ID, {
        personen: parseZahl(personen.input.value, { feld: 'Personen', min: 1, max: 20, ganz: true }),
        zieltage: parseZahl(tage.input.value, { feld: 'Zieltage', min: 1, max: 90, ganz: true }),
      }, haushalt.geaendertAm);
      datenGeaendert();
      toast('Gespeichert. Sollmengen neu berechnet.');
    },
  });
}

function bearbeiteVorwarnung(haushalt) {
  const v = haushalt.vorwarnung;
  const feld = (label, wert) => eingabe({ label: `${label} (Tage vorher)`, value: wert, inputmode: 'numeric' });
  const bald = feld('Bald fällig', v.baldTage);
  const demnaechst = feld('Demnächst fällig', v.demnaechstTage);
  const pruefung = feld('Geräteprüfung', v.pruefungTage);
  const lies = (f, name) => parseZahl(f.input.value, { feld: name, min: 1, max: 730, ganz: true });
  dialog({
    titel: 'Vorwarnzeiten',
    inhalt: [bald.feld, demnaechst.feld, pruefung.feld, h('p', { class: 'leise' }, 'Bei häufigen Prüfungen warnt die App später, z. B. beim monatlichen Test 7 Tage vorher.')],
    async onSpeichern() {
      const vorwarnung = { baldTage: lies(bald, 'Bald fällig'), demnaechstTage: lies(demnaechst, 'Demnächst fällig'), pruefungTage: lies(pruefung, 'Geräteprüfung') };
      if (vorwarnung.demnaechstTage < vorwarnung.baldTage) throw new Error('„Demnächst“ muss mindestens so viele Tage haben wie „Bald“.');
      await aendere('haushalt', HAUSHALT_ID, { vorwarnung }, haushalt.geaendertAm);
      datenGeaendert();
      toast('Gespeichert.');
    },
  });
}

/* ---------- Sicherung ---------- */

async function sichere() {
  const inhalt = erzeugeSicherung(await leseDatenstand(), new Date().toISOString());
  const url = URL.createObjectURL(new Blob([inhalt], { type: 'application/json' }));
  const a = h('a', { href: url, download: `vorrat-sicherung-${heuteIso()}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  toast('Sicherung an den Browser übergeben (Ordner „Downloads“).');
}

function waehleSicherung() {
  const auswahl = h('input', { type: 'file', accept: '.json,application/json' });
  auswahl.addEventListener('change', beiKlick(async () => {
    if (auswahl.files[0]) await zeigeVergleich(await auswahl.files[0].text());
  }));
  auswahl.click();
}

async function zeigeVergleich(text) {
  const { erstelltAm, daten } = liesSicherung(text);
  const zeilen = vergleicheStaende(await leseDatenstand(), daten, formatDatum);
  dialog({
    titel: 'Sicherung einlesen',
    inhalt: [
      h('p', {}, `Sicherung${erstelltAm ? ` vom ${formatDatum(erstelltAm)}` : ''}. Sie ersetzt alles, was jetzt in der App steht, und nach dem Abgleich auch auf den anderen Geräten. Das lässt sich nicht rückgängig machen.`),
      h('table', {},
        h('thead', {}, h('tr', {}, ['', 'Jetzt', 'Sicherung'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, zeilen.map(([name, jetzt, neu]) => h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, jetzt), h('td', {}, neu))))),
      h('button', { type: 'button', class: 'knopf', onclick: beiKlick(sichere) }, 'Zuerst jetzigen Stand sichern'),
    ],
    speichernText: 'Alles ersetzen',
    gefahr: true,
    async onSpeichern() {
      await ersetzeDatenstand(daten);
      datenGeaendert();
      toast('Sicherung eingelesen.');
    },
  });
}
