// Bestandsaufnahme: blättert durch alle Einträge der Bedarfsliste, beginnend beim ersten offenen.
// Jede Antwort wird sofort gespeichert, deshalb kann man jederzeit unterbrechen.

import { ladeAlles } from '../db.js';
import { h } from '../dom.js';
import { formatMenge, heuteIso } from '../format.js';
import { ampel, bedarfsStand, bestand, istAktiv, nachFefo, naechsterOffener, sollmenge } from '../rechnen.js';
import { datenGeaendert } from '../ui.js';
import { PRIORITAET, abgelaufenText, beiKlick, etikett, mengenText, ortsName, speichereMitRueckgaengig } from './bausteine.js';
import { erfassePosten, zeigePosten } from './posten-dialoge.js';

const FERTIG = 'fertig';

// Symbol, Text und Farbe je Stand; nie nur über Farbe
const STAND = {
  offen: ['?', 'Noch offen', 'bald'],
  vorhanden: ['✓', 'Vorhanden', 'gut'],
  teilweise: ['◔', 'Teilweise vorhanden', 'demnaechst'],
  fehlt: ['✕', 'Fehlt', 'abgelaufen'],
  nichtNoetig: ['–', 'Nicht nötig', 'ohne'],
};

let aktuell = null; // ID des gezeigten Eintrags oder FERTIG
let warOffen = null; // ID, wenn der gezeigte Eintrag beim letzten Zeichnen offen war
let zurueckgesetzt = null; // gerade wieder auf offen gesetzt; „Rückgängig“ bleibt dann beim Eintrag
let beantwortet = null; // zuletzt beantworteter Eintrag; nach „Rückgängig“ geht es dorthin zurück

function geheZu(id) {
  aktuell = id;
  warOffen = null;
  beantwortet = null;
  zurueckgesetzt = null;
  datenGeaendert(); // neu zeichnen
}

export async function zeigeBestandsaufnahme() {
  const { haushalt, bedarf, posten, lagerorte } = await ladeAlles();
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
  } else if (aktuell !== FERTIG && warOffen === aktuell && zurueckgesetzt !== aktuell && liste[stelle(aktuell)].entscheidung !== 'offen') {
    // Gerade beantwortet: weiter zum nächsten offenen
    beantwortet = aktuell;
    aktuell = offenAb(stelle(aktuell));
  }

  const i = aktuell === FERTIG ? liste.length : stelle(aktuell);
  const b = liste[i];
  warOffen = b?.entscheidung === 'offen' ? b.id : null;
  const heute = heuteIso();
  const offene = liste.filter((x) => x.entscheidung === 'offen').length;
  const blaettere = (text, ziel, label) => h('button', { type: 'button', class: 'knopf', 'aria-label': label, disabled: !ziel, onclick: () => geheZu(ziel) }, text);

  const kopf = [
    h('a', { class: 'zurueck', href: '#uebersicht' }, '‹ Übersicht'),
    h('h1', {}, 'Bestandsaufnahme'),
    h('progress', { max: liste.length, value: liste.length - offene, 'aria-label': 'Fortschritt' }),
    h('p', {}, h('strong', {}, offene ? `${offene} noch offen` : '✓ Alles geprüft'), ` · ${liste.length - offene} von ${liste.length} geprüft`),
    h('div', { class: 'blaettern' },
      blaettere('‹ Zurück', liste[i - 1]?.id, 'Vorheriger Eintrag'),
      h('span', {}, b ? `${i + 1} / ${liste.length}` : 'Ende'),
      blaettere('Weiter ›', b && (liste[i + 1]?.id ?? (offene ? null : FERTIG)), 'Nächster Eintrag')),
  ];
  if (!b) return [...kopf, h('section', { class: 'karte' }, h('p', {}, '✓ Alles durchgegangen.'), h('a', { class: 'knopf knopf-primaer', href: '#beschaffen' }, 'Was fehlt noch?'))];

  // Eine neue Antwort hebt das Zurücksetzen auf: danach geht es wieder von selbst weiter
  const antworte = (aktion) => beiKlick(() => { zurueckgesetzt = null; return aktion(); });
  const speichere = (text, entscheidung) => speichereMitRueckgaengig(`${b.name}: ${text}`, [{ sammlung: 'bedarf', id: b.id, felder: { entscheidung } }]);
  const knopf = (text, onclick, klasse = '') => h('button', { type: 'button', class: `knopf ${klasse}`, onclick }, text);
  const erfasst = posten.filter((p) => p.bedarfId === b.id && istAktiv(p)).sort(nachFefo);
  const da = bestand(b, posten, heute);
  const [symbol, standText, farbe] = STAND[bedarfsStand(b, posten, haushalt, heute)];
  const abgelaufen = abgelaufenText(da, b);
  const offen = b.entscheidung === 'offen';
  const naechster = offenAb(i);

  return [...kopf, h('section', { class: `karte karte-stand stufe-${farbe}` },
    h('p', { class: 'stand' }, h('span', { 'aria-hidden': 'true' }, `${symbol} `), standText),
    h('p', { class: 'leise' }, `${b.bereich} · ${b.prioritaet} ${PRIORITAET[b.prioritaet]} · Quelle: ${b.quelle}`),
    h('h2', { class: 'frage' }, b.name),
    h('p', {}, h('strong', {}, `${formatMenge(da.vorhanden, b.einheit)} von ${formatMenge(sollmenge(b, haushalt), b.einheit)}`), ' erfasst'),
    abgelaufen && h('p', {}, abgelaufen),
    b.hinweis && h('p', {}, b.hinweis),
    b.notiz && h('p', { class: 'leise' }, `Notiz: ${b.notiz}`),
    erfasst.length > 0 && h('h3', {}, 'Schon erfasst'),
    h('ul', { class: 'liste' }, erfasst.map((p) => h('li', {}, h('button', { type: 'button', class: 'zeile zeile-knopf', onclick: beiKlick(() => zeigePosten(p.id)) },
      h('span', { class: 'zeile-text' }, h('strong', {}, p.bezeichnung), etikett(ampel(p, b, haushalt.vorwarnung, heute), p, b), h('small', {}, ortsName(p.lagerortId, lagerorte))),
      h('span', { class: 'zeile-wert' }, mengenText(p, b)))))),
    h('div', { class: 'aktionen' },
      offen && erfasst.length > 0 && knopf('Stimmt so', antworte(() => speichere('geprüft.', 'gewollt')), 'knopf-primaer'),
      knopf(erfasst.length ? 'Weitere erfassen' : 'Haben wir', antworte(() => erfassePosten({ vorgabe: { bedarfId: b.id } })), erfasst.length ? '' : 'knopf-primaer'),
      !erfasst.length && b.entscheidung !== 'gewollt' && knopf('Fehlt', antworte(() => speichere('fehlt, steht unter Beschaffen.', 'gewollt'))),
      b.entscheidung !== 'nichtNoetig' && knopf('Brauchen wir nicht', antworte(() => speichere('nicht nötig.', 'nichtNoetig'))),
      !offen && knopf('Wieder auf offen setzen', beiKlick(async () => {
        zurueckgesetzt = b.id;
        beantwortet = null;
        await speichere('wieder offen.', 'offen');
      })),
      !offen && naechster !== FERTIG && knopf('Zum nächsten offenen', () => geheZu(naechster))))];
}
