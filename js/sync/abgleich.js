// Verbindet den Ablauf des Abgleichs mit App, Anmeldung und Anzeige.
//
// Wann abgeglichen wird: beim Antippen der Anzeige, kurz nach jeder Änderung, wenn das Netz
// zurückkommt und wenn die App wieder in den Vordergrund kommt. Fehlt die Google-Anmeldung, holt
// sie das nächste Antippen irgendwo in der App nach (Schutzregeln in auto-anmeldung.js).

import { ersetzeWennGleich, leseDatenstand, leseMeta, schreibeMeta } from '../db.js';
import { geraet, geraeteName } from '../geraet.js';
import { wennRuhig, wirdEingegeben } from '../ui.js';
import { Aufgeschoben, erzeugeAblauf } from './ablauf.js';
import { anmelden, gleichesKonto, holeToken, internetDa, ladeGsi, vergissToken } from './anmeldung.js';
import { erzeugeAutoAnmeldung } from './auto-anmeldung.js';
import { KeineVerbindung, NichtAngemeldet, erzeugeDrive } from './drive.js';
import { anzahlUnterschiede } from './zusammenfuehren.js';

const VERZOEGERUNG = 2000; // ms nach der letzten Änderung

export const einrichtung = () => ({ clientId: geraet.lies('client-id') ?? '', konto: geraet.lies('konto') ?? '', name: geraeteName() ?? '' });
export function speichereEinrichtung({ clientId, konto, name }) {
  geraet.schreib('client-id', clientId);
  geraet.schreib('konto', konto);
  geraet.schreib('geraet-name', name);
  geraet.schreib('drive-aktiv', '1');
  vergissToken();
  drive.vergissOrdner();
  geprueftesKonto = null;
}
export const istVerbunden = () => geraet.lies('drive-aktiv') === '1' && Boolean(einrichtung().clientId && einrichtung().konto);

/** zustand: aus, anmelden, laeuft, ok, offline, konflikt, konto, fehler · offen = noch nicht hochgeladene Änderungen */
export const status = { zustand: 'aus', text: '', letzter: geraet.lies('letzter-abgleich'), offen: 0 };
function setzeStatus(zustand, text) {
  Object.assign(status, { zustand, text });
  window.dispatchEvent(new Event('abgleich-status'));
}

let geprueftesKonto = null; // Adresse, die Google für die laufende Anmeldung bestätigt hat
let kontoWaehlen = false;

export const drive = erzeugeDrive({ holeToken, beiAbgelehnt: vergissToken });
const frage = { erstesVerbinden: async () => null, konflikte: async () => null };
export const setzeFragen = (f) => Object.assign(frage, f);

const ablauf = erzeugeAblauf({
  db: { leseDatenstand, leseMeta, schreibeMeta, ersetzeWennGleich },
  drive,
  frage: {
    erstesVerbinden: () => { setzeStatus('konflikt', 'Bitte entscheiden'); return frage.erstesVerbinden(); },
    konflikte: (...a) => { setzeStatus('konflikt', 'Bitte entscheiden'); return frage.konflikte(...a); },
  },
  ruhe: wennRuhig,
  // Zufällige Pause, damit zwei Geräte nicht im Gleichtakt gegeneinander schreiben
  pause: (i) => new Promise((r) => { setTimeout(r, 200 + Math.random() * 800 * (i + 1)); }),
});

/** Passt das angemeldete Konto? Sonst entstünde dort unbemerkt ein zweiter Bestand. */
async function pruefeKonto() {
  if (geprueftesKonto) return true;
  const { konto } = einrichtung();
  const angemeldet = await drive.konto();
  if (!gleichesKonto(angemeldet, konto)) {
    vergissToken();
    drive.vergissOrdner();
    kontoWaehlen = true;
    setzeStatus('konto', `Falsches Google-Konto: angemeldet ist ${angemeldet}, eingetragen ist ${konto}. Es wurde nichts abgeglichen.`);
    return false;
  }
  geprueftesKonto = angemeldet;
  kontoWaehlen = false;
  return true;
}
export const verbundenesKonto = () => (holeToken() ? geprueftesKonto : null);

async function zaehleOffene() {
  const basis = istVerbunden() ? await ablauf.stand() : null;
  status.offen = basis ? anzahlUnterschiede(basis, await leseDatenstand()) : 0;
  window.dispatchEvent(new Event('abgleich-status'));
}

let laeuft = null;
let nochmal = false;
let aufgeschoben = false; // „Später“ gewählt: erst wieder fragen, wenn der Nutzer die Anzeige antippt

function gleicheAb() {
  if (laeuft) { nochmal = true; return laeuft; }
  laeuft = einAbgleich().finally(() => {
    laeuft = null;
    if (nochmal) { nochmal = false; planeAbgleich(); }
  });
  return laeuft;
}

async function einAbgleich() {
  if (!istVerbunden()) return setzeStatus('aus', '');
  if (!navigator.onLine) return setzeStatus('offline', 'Kein Internet. Änderungen werden später abgeglichen.');
  if (!holeToken()) return setzeStatus('anmelden', 'Zum Abgleichen antippen und bei Google anmelden.');
  if (aufgeschoben) return null;
  // Nur ein Fenster der App gleicht gleichzeitig ab
  return navigator.locks.request('vorrat-abgleich', { ifAvailable: true }, async (sperre) => {
    if (!sperre) return;
    try {
      setzeStatus('laeuft', 'Wird abgeglichen …');
      if (!await pruefeKonto()) return;
      await ablauf.gleicheAb();
      status.letzter = new Date().toISOString();
      geraet.schreib('letzter-abgleich', status.letzter);
      setzeStatus('ok', 'Mit Google Drive abgeglichen');
    } catch (err) {
      if (err instanceof NichtAngemeldet) setzeStatus('anmelden', `${err.message} Zum Anmelden antippen.`);
      else if (err instanceof KeineVerbindung) setzeStatus('offline', err.message);
      else if (err instanceof Aufgeschoben) { aufgeschoben = true; setzeStatus('konflikt', `${err.message} Zum Entscheiden antippen.`); }
      else { console.error(err); setzeStatus('fehler', err?.message ?? String(err)); }
    }
    await zaehleOffene();
  });
}

let vonHand = false; // Anmeldung über die Anzeige läuft gerade

async function meldeAn() {
  const { clientId, konto } = einrichtung();
  geprueftesKonto = null;
  try {
    await anmelden({ clientId, konto, kontoWaehlen });
  } catch (err) {
    if (!holeToken()) setzeStatus('anmelden', err.message);
    throw err;
  }
}

const auto = erzeugeAutoAnmeldung({
  // Nur wenn der Abgleich auf diesem Gerät schon einmal geklappt hat und das Konto stimmt
  darf: () => istVerbunden() && Boolean(status.letzter) && !kontoWaehlen && navigator.onLine
    && !holeToken() && !laeuft && !vonHand && !wirdEingegeben(),
  internetDa,
  // Kurz warten: Ein Formular öffnet sich erst einen Moment nach dem Antippen
  vorbereiten: () => Promise.all([ladeGsi(), new Promise((r) => { setTimeout(r, 600); })]),
  tippenGilt: () => navigator.userActivation?.isActive !== false,
  anmelden: meldeAn,
});

/** Antippen der Anzeige: bei Bedarf anmelden, dann abgleichen. Muss direkt aus dem Antippen kommen. */
export async function jetztAbgleichen() {
  if (!istVerbunden()) return;
  aufgeschoben = false;
  if (!navigator.onLine) { setzeStatus('offline', 'Kein Internet. Änderungen werden später abgeglichen.'); return; }
  if (!holeToken()) {
    vonHand = true;
    try {
      await meldeAn();
    } catch (err) {
      auto.pausiere(); // wer hier abbricht, will das Fenster nicht gleich wieder sehen
      throw err;
    } finally {
      vonHand = false;
    }
  }
  // Ein schon laufender Abgleich kennt die letzte Änderung vielleicht noch nicht
  if (laeuft) await laeuft;
  await gleicheAb();
}

export function trennen() {
  geraet.schreib('drive-aktiv', '0');
  vergissToken();
  geprueftesKonto = null;
  setzeStatus('aus', '');
}

let uhr = null;
function planeAbgleich() {
  clearTimeout(uhr);
  uhr = setTimeout(gleicheAb, VERZOEGERUNG);
}

export function starteAutomatik() {
  gleicheAb(); // ohne Anmeldung nur die Anzeige setzen
  zaehleOffene();
  window.addEventListener('db-geaendert', () => {
    if (!istVerbunden()) return;
    zaehleOffene();
    planeAbgleich();
  });
  document.addEventListener('click', async () => { if (await auto.beiAntippen()) await gleicheAb(); }, true);
  window.addEventListener('online', () => gleicheAb());
  window.addEventListener('offline', () => istVerbunden() && setzeStatus('offline', 'Kein Internet. Änderungen werden später abgeglichen.'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') gleicheAb(); });
}
