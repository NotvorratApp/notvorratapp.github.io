// Startpunkt der App: Datenbank vorbereiten, Ansichten umschalten, Hell/Dunkel, Aktualisierung.

import { initialisiere } from './db.js';
import { h } from './dom.js';
import { heuteIso } from './format.js';
import { zeigeUebersicht } from './views/uebersicht.js';
import { zeigeVorrat } from './views/vorrat.js';
import { zeigeBeschaffen } from './views/beschaffen.js';
import { zeigeEinstellungen } from './views/einstellungen.js';
import { zeigeBedarfsliste } from './views/bedarfsliste.js';
import { zeigeBestandsaufnahme } from './views/bestandsaufnahme.js';
import { zeigeLagerorte } from './views/lagerorte.js';
import { zeigeNotfallliste } from './views/notfallliste.js';
import { zeigePapierkorb } from './views/papierkorb.js';
import { erfassePosten } from './views/posten-dialoge.js';
import { richteAnzeigeEin } from './views/abgleich-ui.js';
import { beiKlick } from './views/bausteine.js';

const ANSICHTEN = {
  uebersicht: { titel: 'Übersicht', zeige: zeigeUebersicht },
  'uebersicht/bestandsaufnahme': { titel: 'Bestandsaufnahme', zeige: zeigeBestandsaufnahme },
  'uebersicht/notfallliste': { titel: 'Notfallliste', zeige: zeigeNotfallliste },
  vorrat: { titel: 'Vorrat', zeige: zeigeVorrat },
  beschaffen: { titel: 'Beschaffen', zeige: zeigeBeschaffen },
  einstellungen: { titel: 'Einstellungen', zeige: zeigeEinstellungen },
  'einstellungen/bedarf': { titel: 'Bedarfsliste', zeige: zeigeBedarfsliste },
  'einstellungen/lagerorte': { titel: 'Lagerorte', zeige: zeigeLagerorte },
  'einstellungen/papierkorb': { titel: 'Papierkorb', zeige: zeigePapierkorb },
};

const inhalt = document.getElementById('inhalt');

let gezeigt = null;
async function zeige() {
  const wunsch = location.hash.slice(1);
  const name = ANSICHTEN[wunsch] ? wunsch : 'uebersicht';
  const neu = name !== gezeigt;
  gezeigt = name;
  for (const a of document.querySelectorAll('.nav [data-tab]')) {
    if (a.dataset.tab === name.split('/')[0]) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.title = `${ANSICHTEN[name].titel} – NotvorratApp`;
  try {
    // Jede Ansicht liefert ihre Elemente; erst danach wird getauscht (kein Flackern)
    const elemente = await ANSICHTEN[name].zeige();
    if (gezeigt !== name) return; // inzwischen wurde weitergetippt
    const oben = neu ? 0 : window.scrollY;
    inhalt.replaceChildren(...elemente);
    window.scrollTo(0, oben);
  } catch (err) {
    zeigeFehler(err);
  }
}

function zeigeFehler(err) {
  console.error(err);
  inhalt.replaceChildren(h('div', { class: 'karte fehler', role: 'alert' },
    h('strong', {}, 'Es ist ein Fehler aufgetreten. '), err?.message ?? String(err)));
}

/* ---------- Hell / Dunkel ---------- */

const themeKnopf = document.getElementById('theme-umschalter');
const istDunkel = () => document.documentElement.getAttribute('data-theme') === 'dunkel';

function beschrifteThemeKnopf() {
  const text = istDunkel() ? 'Zum hellen Modus wechseln' : 'Zum dunklen Modus wechseln';
  themeKnopf.setAttribute('aria-label', text);
  themeKnopf.title = text;
}

themeKnopf.addEventListener('click', () => {
  const theme = istDunkel() ? 'hell' : 'dunkel';
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem('vorrat-theme', theme); } catch { /* privater Modus */ }
  document.querySelector('meta[name="theme-color"]').setAttribute('content', theme === 'dunkel' ? '#0f1310' : '#f4f7f4');
  beschrifteThemeKnopf();
});
beschrifteThemeKnopf();

/* ---------- Offline und Aktualisierung ---------- */

// Eine neue Version lädt im Hintergrund und wartet. Erst der Knopf aktiviert sie,
// damit die App nie von selbst mitten in einer Eingabe neu lädt.
async function richteAktualisierungEin() {
  if (!('serviceWorker' in navigator)) return;
  const leiste = document.getElementById('neue-version');
  const zeigeLeiste = () => { leiste.hidden = false; };
  let gewuenscht = false;
  let hatteVersion = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.dispatchEvent(new Event('offline-bereit'));
    if (gewuenscht) location.reload();
    else if (hatteVersion) zeigeLeiste(); // in einem anderen Fenster aktualisiert
    hatteVersion = true;
  });

  const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
  leiste.querySelector('button').addEventListener('click', () => {
    gewuenscht = true;
    if (reg.waiting) reg.waiting.postMessage('aktivieren');
    else location.reload();
  });
  if (reg.waiting && navigator.serviceWorker.controller) zeigeLeiste();
  const beobachte = (worker) => worker?.addEventListener('statechange', () => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) zeigeLeiste();
  });
  beobachte(reg.installing);
  reg.addEventListener('updatefound', () => beobachte(reg.installing));

  // Beim Zurückkehren in die App nach einer neuen Version sehen; ohne Netz passiert nichts
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reg.update().catch(() => {});
  });
}

/* ---------- Start ---------- */

async function start() {
  richteAktualisierungEin().catch((err) => console.warn('Offline-Speicher nicht eingerichtet:', err));
  try {
    await initialisiere();
  } catch (err) {
    zeigeFehler(err);
    return;
  }
  window.addEventListener('hashchange', zeige);
  window.addEventListener('daten-geaendert', zeige);
  window.addEventListener('offline-bereit', () => { if (gezeigt === 'einstellungen') zeige(); });
  document.getElementById('erfassen').addEventListener('click', beiKlick(() => erfassePosten()));
  await zeige();
  richteAnzeigeEin();
  window.addEventListener('abgleich-status', () => { if (['uebersicht', 'einstellungen'].includes(gezeigt)) zeige(); });
  // Bleibt die App über Mitternacht offen, stimmen Ampel und Fristen nach dem Zurückkehren wieder
  let tag = heuteIso();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && tag !== heuteIso()) { tag = heuteIso(); zeige(); }
  });
  // Den Browser bitten, die Daten nicht von selbst zu löschen
  navigator.storage?.persist?.().then(() => window.dispatchEvent(new Event('offline-bereit'))).catch(() => {});
}

start();
