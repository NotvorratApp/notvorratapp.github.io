// Vorrat: Tabelle nach Bedarf gruppiert, zum Auf- und Zuklappen, Sortieren, Filtern und Suchen.

import { ladeAlles } from '../db.js';
import { h } from '../dom.js';
import { formatDatum, formatInhalt, formatPackungsinhalt, heuteIso } from '../format.js';
import { STUFEN, istAktiv } from '../rechnen.js';
import { BEREICHE, MERKPOSTEN_IDS } from '../startdaten.js';
import { auswahl, dialog, suchfeld } from '../ui.js';
import { erzeugeVorratsliste, packungssumme } from '../vorratsliste.js';
import { PRIORITAET, STUFE, SYMBOL, beiKlick, etikett, mehrzahl, meldungText, mengenText, sortierteOrte } from './bausteine.js';
import { zeigePosten } from './posten-dialoge.js';

const SPALTEN = [['was', 'Was'], ['menge', 'Menge'], ['ablauf', 'Fällig'], ['ort', 'Ort'], ['prioritaet', 'Priorität']];
const KEIN_FILTER = { bereich: '', prioritaet: '', ort: '', zustand: '' };

// Bleibt erhalten, solange die App offen ist
const zustand = { suche: '', sortierung: { spalte: 'was', ab: false }, filter: { ...KEIN_FILTER }, filterOffen: false };
const offen = new Set(); // aufgeklappte Gruppen ohne Suche und Filter
const geschlossen = new Set(); // zugeklappte Gruppen, während Suche oder Filter alles aufklappen

export async function zeigeVorrat() {
  const daten = await ladeAlles();
  const heute = heuteIso();
  const tabelle = h('div', {});
  const filterZahl = () => Object.values(zustand.filter).filter(Boolean).length;
  const eingeschraenkt = () => Boolean(zustand.suche.trim()) || filterZahl() > 0;
  const istOffen = (id) => (eingeschraenkt() ? !geschlossen.has(id) : offen.has(id));

  const filterKnopf = h('button', { type: 'button', class: 'knopf', onclick: () => { zustand.filterOffen = !zustand.filterOffen; zeichne(); } });
  const wahlfeld = (name, label, optionen) => {
    const { feld, select } = auswahl({ label, optionen: [['', 'Alle'], ...optionen], wert: zustand.filter[name] });
    if (select.selectedIndex < 0) { select.value = ''; zustand.filter[name] = ''; } // z. B. gelöschter Lagerort
    select.addEventListener('change', () => { zustand.filter[name] = select.value; geschlossen.clear(); zeichne(); });
    return { feld, select };
  };
  const felder = [
    wahlfeld('bereich', 'Bereich', BEREICHE.map((b) => [b, b])),
    wahlfeld('prioritaet', 'Priorität', Object.entries(PRIORITAET).map(([w, t]) => [w, `${w} ${t}`])),
    wahlfeld('ort', 'Lagerort', [...sortierteOrte(daten.lagerorte).map((o) => [o.id, o.name]), ['ohne', 'Ohne Ort']]),
    wahlfeld('zustand', 'Zustand', STUFEN.map((s) => [s, STUFE[s]])),
  ];
  const zurueck = h('button', {
    type: 'button', class: 'knopf',
    onclick: () => { zustand.filter = { ...KEIN_FILTER }; for (const f of felder) f.select.value = ''; geschlossen.clear(); zeichne(); },
  }, 'Filter zurücksetzen');
  const filterfeld = h('div', { class: 'karte filterfeld' }, felder.map((f) => f.feld), zurueck);

  function sortiere(spalte) {
    const s = zustand.sortierung;
    zustand.sortierung = { spalte, ab: s.spalte === spalte ? !s.ab : false };
    zeichne();
    tabelle.querySelector(`[data-spalte="${spalte}"]`)?.focus({ preventScroll: true });
  }

  function klappe(id) {
    const menge = eingeschraenkt() ? geschlossen : offen;
    if (menge.has(id)) menge.delete(id); else menge.add(id);
    zeichne();
    tabelle.querySelector(`[data-gruppe="${id}"]`)?.focus({ preventScroll: true });
  }

  function zeichne() {
    filterKnopf.textContent = filterZahl() ? `Filter (${filterZahl()})` : 'Filter';
    filterKnopf.setAttribute('aria-expanded', String(zustand.filterOffen));
    filterKnopf.classList.toggle('aktiv', filterZahl() > 0);
    filterfeld.hidden = !zustand.filterOffen;
    zurueck.disabled = !filterZahl();
    const gruppen = erzeugeVorratsliste(daten, zustand, heute);
    if (!gruppen.length) {
      tabelle.replaceChildren(h('p', { class: 'karte' }, daten.posten.some(istAktiv) ? 'Kein passender Posten.' : 'Noch nichts erfasst. Mit „+“ geht es los.'));
      return;
    }
    const { spalte: nach, ab } = zustand.sortierung;
    tabelle.replaceChildren(h('table', { class: 'vorrat' },
      h('thead', {}, h('tr', {}, SPALTEN.map(([spalte, titel]) => h('th', { scope: 'col', class: `sp-${spalte}`, 'aria-sort': nach === spalte ? (ab ? 'descending' : 'ascending') : 'none' },
        h('button', { type: 'button', 'data-spalte': spalte, onclick: () => sortiere(spalte) }, titel, h('span', { 'aria-hidden': 'true' }, nach === spalte ? (ab ? ' ▼' : ' ▲') : '')))))),
      h('tbody', {}, gruppen.map((g) => gruppe(g, istOffen(g.bedarf.id), klappe)))));
  }

  zeichne();
  return [
    h('h1', {}, 'Vorrat'),
    h('div', { class: 'suchzeile' }, suchfeld('Vorrat durchsuchen', zustand.suche, (w) => { zustand.suche = w; geschlossen.clear(); zeichne(); }), filterKnopf),
    filterfeld, tabelle,
    h('a', { class: 'knopf', href: '#uebersicht/notfallliste' }, 'Notfallliste drucken'),
  ];
}

/** Gruppe mit ihren Zeilen. Ein einzelner Posten, der so heißt wie der Bedarf (Gasgrill), braucht kein „+“. */
function gruppe(g, auf, klappe) {
  const [erste] = g.zeilen;
  if (g.zeilen.length === 1 && erste.name === g.name) return zeile(erste, 'einzeln');
  return [
    h('tr', { class: 'gruppe', onclick: () => klappe(g.bedarf.id) },
      h('th', { scope: 'row', class: 'sp-was' }, h('button', { type: 'button', 'data-gruppe': g.bedarf.id, 'aria-expanded': String(auf) },
        h('span', { class: 'klappzeichen', 'aria-hidden': 'true' }, auf ? '−' : '+'), h('span', {}, g.name, h('small', {}, ` (${g.zeilen.length})`)))),
      h('td', { class: 'sp-menge' }, mengeKurz(g.zeilen.flatMap((z) => z.posten), g)),
      h('td', { class: 'sp-ablauf' }, ablauf(g.meldung, null, g.bedarf)),
      h('td', { class: 'sp-ort' }, g.ort ?? (g.orte > 1 ? `${g.orte} Orte` : '–')),
      h('td', { class: 'sp-prioritaet' }, PRIORITAET[g.bedarf.prioritaet])),
    auf && g.zeilen.map((z) => zeile(z, 'kind')),
  ];
}

function zeile(z, klasse) {
  const oeffne = beiKlick(() => (z.posten.length === 1 ? zeigePosten(z.posten[0].id) : waehlePosten(z)));
  const inhalt = z.posten.length > 1 || z.posten[0].packungsinhalt ? packungssumme(z.posten) : null;
  return h('tr', { class: klasse, onclick: oeffne },
    h('th', { scope: 'row', class: 'sp-was' }, h('button', { type: 'button' }, h('span', {}, z.name, z.posten.length > 1 && h('small', {}, ` (${z.posten.length}×)`),
      z.posten[0].staerke && h('small', { class: 'zusatz' }, z.posten[0].staerke)))),
    h('td', { class: 'sp-menge' }, mengeKurz(z.posten, z), inhalt && h('small', { class: 'zusatz' }, formatPackungsinhalt(inhalt))),
    h('td', { class: 'sp-ablauf' }, ablauf(z.meldung, z.posten[0], z.bedarf)),
    h('td', { class: 'sp-ort' }, z.ort ?? '–'),
    h('td', { class: 'sp-prioritaet' }, PRIORITAET[z.bedarf.prioritaet]));
}

function mengeKurz(posten, { bedarf, menge }) {
  if (!MERKPOSTEN_IDS.includes(bedarf.id)) {
    const text = formatInhalt(menge, bedarf.einheit);
    // „Packungen“ ist für die schmale Spalte am Handy zu lang
    return bedarf.einheit === 'Packung' ? [h('span', { class: 'nur-breit' }, text), h('span', { class: 'nur-schmal' }, text.replace(/Packung(en)?/, 'Pack.'))] : text;
  }
  return posten.every((p) => p.reichtTage) ? mehrzahl(posten.reduce((s, p) => s + p.reichtTage, 0), 'Tag', 'Tage') : 'da';
}

/** Symbol und Datum; am Handy mit zweistelligem Jahr. Der volle Text steht im Tooltip und für Vorleseprogramme. */
function ablauf(m, p, bedarf) {
  const lang = p ? meldungText(m, p, bedarf) : `${STUFE[m.stufe]}${m.datum ? `: ${formatDatum(m.datum)}` : ''}`;
  if (m.stufe === 'ohne') return h('span', { title: lang }, h('span', { 'aria-hidden': 'true' }, '–'), h('span', { class: 'nur-vorlesen' }, lang));
  const datum = m.datum ? formatDatum(m.datum) : 'prüfen';
  const marke = h('span', { class: `etikett stufe-${m.stufe}`, title: lang },
    h('span', { 'aria-hidden': 'true' }, `${SYMBOL[m.stufe]} `, h('span', { class: 'nur-breit' }, datum), h('span', { class: 'nur-schmal' }, m.datum ? `${datum.slice(0, 6)}${datum.slice(8)}` : datum)),
    h('span', { class: 'nur-vorlesen' }, lang));
  // Bei Geräten ist das Datum die nächste Prüfung, kein Ablauf
  return m.was === 'pruefung' && m.datum ? [marke, h('small', { class: 'zusatz', 'aria-hidden': 'true' }, 'Prüfung')] : marke;
}

/** Zusammengefasste Zeile: die einzelnen Posten zur Auswahl */
function waehlePosten(z) {
  const dlg = dialog({
    titel: z.name, speichernText: null, abbrechenText: 'Schließen',
    inhalt: [
      h('p', { class: 'leise' }, `${z.posten.length} gleichartige Posten, zusammen `, mengeKurz(z.posten, z), '. Welchen möchtest du öffnen?'),
      h('ul', { class: 'liste' }, z.posten.map((p) => h('li', {}, h('button', { type: 'button', class: 'zeile zeile-knopf', onclick: beiKlick(async () => { await zeigePosten(p.id); dlg.close(); }) },
        h('span', { class: 'zeile-text' }, h('strong', {}, mengenText(p, z.bedarf)), etikett(z.meldung, p, z.bedarf), p.notiz && h('small', {}, `Notiz: ${p.notiz}`)),
        h('span', { class: 'zeile-wert' }, '›'))))),
    ],
  });
}
