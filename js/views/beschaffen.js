// Beschaffen: alles mit Fehlmenge, nach Priorität. „Gekauft“ öffnet die Erfassung mit der Restmenge.

import { ladeAlles } from '../db.js';
import { h } from '../dom.js';
import { heuteIso, istZaehlbar } from '../format.js';
import { luecken } from '../rechnen.js';
import { NOTFALLLISTE_ID } from '../startdaten.js';
import { PRIORITAET, abgelaufenText, beiKlick, bestandText, fehltText } from './bausteine.js';
import { erfassePosten } from './posten-dialoge.js';

let ziel = null; // Eintrag, zu dem die Übersicht springen will

/** Öffnet „Beschaffen“ beim angegebenen Bedarf */
export function springeZu(bedarfId) {
  ziel = bedarfId;
  location.hash = 'beschaffen';
}

/** Nach dem Zeichnen: Eintrag in die Mitte holen, hervorheben und seinen Knopf auswählen */
function zeigeZiel() {
  const eintrag = document.querySelector(`[data-luecke="${ziel}"]`);
  ziel = null;
  if (!eintrag) return;
  eintrag.scrollIntoView({ block: 'center' });
  eintrag.classList.add('hervorgehoben');
  eintrag.querySelector('.knopf').focus({ preventScroll: true });
}

export async function zeigeBeschaffen() {
  if (ziel) setTimeout(zeigeZiel, 60); // erst zeichnet app.js die Ansicht und scrollt nach oben
  const { haushalt, bedarf, posten } = await ladeAlles();
  const alle = luecken(bedarf, posten, haushalt, heuteIso());
  const ungeprueft = alle.filter((l) => l.bedarf.entscheidung === 'offen').length;
  return [
    h('h1', {}, 'Beschaffen'),
    ungeprueft > 0 && h('p', { class: 'hinweis' }, `${ungeprueft} davon sind noch nicht geprüft und vielleicht schon da. `,
      h('a', { href: '#uebersicht/bestandsaufnahme' }, 'Zur Bestandsaufnahme')),
    !alle.length && h('p', { class: 'karte' }, '✓ Es fehlt nichts.'),
    ...[1, 2, 3].map((prio) => {
      const teil = alle.filter((l) => l.bedarf.prioritaet === prio);
      return teil.length > 0 && h('section', { class: 'karte' },
        h('h2', {}, `${prio} ${PRIORITAET[prio]} (${teil.length})`),
        h('ul', { class: 'liste' }, teil.map((l) => zeile(l, haushalt, posten))));
    }),
  ].filter(Boolean);
}

function zeile(luecke, haushalt, posten) {
  const { bedarf: b, fehlt, bestand, tage } = luecke;
  const abgelaufen = abgelaufenText(bestand, b);
  const vorgabe = { bedarfId: b.id, gekauftAm: heuteIso(), reichtTage: tage === null ? null : haushalt.zieltage - tage, ...(istZaehlbar(b.einheit) ? { anzahl: Math.ceil(fehlt), inhalt: 1 } : { anzahl: 1, inhalt: fehlt }) };
  return h('li', { class: 'zeile', 'data-luecke': b.id },
    h('span', { class: 'zeile-text' },
      h('strong', {}, b.name),
      h('span', {}, fehltText(luecke, haushalt)),
      h('small', {}, `${bestandText(b, posten, haushalt, heuteIso())}${b.entscheidung === 'offen' ? ' · noch nicht geprüft' : ''}`),
      abgelaufen && h('small', {}, abgelaufen),
      b.hinweis && h('small', {}, b.hinweis),
      b.notiz && h('small', {}, `Notiz: ${b.notiz}`)),
    b.id === NOTFALLLISTE_ID ? h('a', { class: 'knopf', href: '#uebersicht/notfallliste' }, 'Drucken') : h('button', { type: 'button', class: 'knopf', 'aria-label': `Gekauft: ${b.name}`, onclick: beiKlick(() => erfassePosten({ vorgabe })) }, 'Gekauft'));
}
