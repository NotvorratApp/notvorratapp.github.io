// Oberfläche des Abgleichs: Anzeige oben, Konfliktabfrage, Einrichtung, Backups.

import { h } from '../dom.js';
import { formatDatum, formatInhalt, formatMenge, formatPackungsinhalt } from '../format.js';
import * as abgleich from '../sync/abgleich.js';
import { dialog, eingabe, frage, toast } from '../ui.js';
import { ENTSCHEIDUNG, PRIORITAET, beiKlick, mehrzahl } from './bausteine.js';

export const zeitpunkt = (iso) => new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/* ---------- Anzeige oben ---------- */

const SYMBOL = { wartet: '⟳', anmelden: '☁', laeuft: '⟳', ok: '✓', offline: '⌁', konflikt: '?', konto: '!', fehler: '!' };
const KURZ = { wartet: 'Wartet', anmelden: 'Anmelden', laeuft: 'Läuft …', ok: 'Aktuell', offline: 'Offline', konflikt: 'Entscheiden', konto: 'Falsches Konto', fehler: 'Fehler' };

export function richteAnzeigeEin() {
  abgleich.setzeFragen({ erstesVerbinden, konflikte });
  const knopf = document.getElementById('abgleich');
  const zeige = () => {
    const { text, offen, letzter } = abgleich.status;
    // „Aktuell“ nur, wenn wirklich nichts mehr aussteht
    const zustand = abgleich.status.zustand === 'ok' && offen > 0 ? 'wartet' : abgleich.status.zustand;
    knopf.hidden = zustand === 'aus';
    knopf.dataset.zustand = zustand;
    const wartend = offen > 0 && ['anmelden', 'offline', 'fehler', 'wartet'].includes(zustand);
    knopf.replaceChildren(h('span', { 'aria-hidden': 'true' }, `${SYMBOL[zustand] ?? ''} `), wartend ? `${KURZ[zustand]} (${offen})` : KURZ[zustand] ?? '');
    const lang = [zustand !== 'wartet' && text, wartend && `${mehrzahl(offen, 'Änderung ist', 'Änderungen sind')} noch nicht hochgeladen.`, letzter && `Zuletzt abgeglichen: ${zeitpunkt(letzter)}.`].filter(Boolean).join(' ');
    knopf.title = lang;
    knopf.setAttribute('aria-label', `Google Drive: ${lang}`);
  };
  window.addEventListener('abgleich-status', zeige);
  knopf.addEventListener('click', tippeAn);
  abgleich.starteAutomatik();
  zeige();
}

/** Abgleichen nach Antippen; das Ergebnis erscheint als Meldung */
export const tippeAn = beiKlick(async () => {
  await abgleich.jetztAbgleichen();
  if (abgleich.status.zustand !== 'laeuft') toast(abgleich.status.text);
});

/* ---------- Rückfragen ---------- */

const wahl = (name, wert, titel, ...text) => h('label', { class: 'wahl' }, h('input', { type: 'radio', name, value: wert }), h('span', {}, h('strong', {}, titel), text));

function erstesVerbinden() {
  return new Promise((resolve) => {
    let antwort = null;
    const dlg = dialog({
      titel: 'In Google Drive liegen schon Daten',
      inhalt: [
        h('p', {}, 'Auch auf diesem Gerät habt ihr schon etwas eingetragen. Was soll gelten?'),
        wahl('erstes', 'zusammen', 'Zusammenführen', h('small', {}, 'Beides behalten. Bei Widersprüchen fragt die App nach.')),
        wahl('erstes', 'fern', 'Nur die Daten aus Drive', h('small', {}, 'Einträge dieses Geräts werden ersetzt, zum Beispiel nach dem Ausprobieren. Sie bleiben als Backup in Drive.')),
      ],
      speichernText: 'Weiter', abbrechenText: 'Später',
      onSpeichern() {
        antwort = dlg.querySelector('input:checked')?.value ?? null;
        if (!antwort) throw new Error('Bitte eine Möglichkeit wählen.');
      },
    });
    dlg.addEventListener('close', () => resolve(antwort));
  });
}

const SAMMLUNG = { haushalt: 'Haushalt', bedarf: 'Bedarfsliste', posten: 'Posten', lagerorte: 'Lagerort' };
const FELD = {
  personen: 'Personen', zieltage: 'Zieltage', vorwarnung: 'Vorwarnzeiten', name: 'Name', bereich: 'Bereich', sollEigen: 'Eigenes Soll', prioritaet: 'Priorität',
  entscheidung: 'Entscheidung', notiz: 'Notiz', reihenfolge: 'Reihenfolge', bezeichnung: 'Bezeichnung', bedarfId: 'Gehört zu', anzahl: 'Anzahl', inhalt: 'Inhalt je Packung',
  datum: 'Datum', datumsart: 'Art des Datums', gutBis: 'Geprüft, gut bis', lagerortId: 'Lagerort', gekauftAm: 'Gekauft am', zuletztGeprueftAm: 'Zuletzt geprüft am',
  packungsinhalt: 'Packungsinhalt', staerke: 'Wirkstärke', reichtTage: 'Reicht für Tage', geloeschtAm: 'Papierkorb',
};

function feldText(feld, wert, d, stand) {
  if (feld === 'geloeschtAm') return wert ? 'ja' : 'nein';
  if (wert === null || wert === undefined || wert === '') return '–';
  if (feld === 'entscheidung') return ENTSCHEIDUNG[wert];
  if (feld === 'prioritaet') return `${wert} ${PRIORITAET[wert]}`;
  if (feld === 'vorwarnung') return `${wert.baldTage} / ${wert.demnaechstTage} / ${wert.pruefungTage} Tage`;
  if (feld === 'sollEigen') return `${formatMenge(wert.menge, d.einheit)}${wert.typ === 'jePersonUndTag' ? ' je Person und Tag' : ''}`;
  if (feld === 'datumsart') return { mhd: 'MHD', verbrauch: 'zu verbrauchen bis', verfall: 'Verfallsdatum', ohne: 'ohne' }[wert];
  if (feld === 'lagerortId') return stand.lagerorte.find((o) => o.id === wert)?.name ?? 'gelöschter Ort';
  if (feld === 'bedarfId') return stand.bedarf.find((b) => b.id === wert)?.name ?? '–';
  if (feld === 'packungsinhalt') return formatPackungsinhalt(wert);
  if (feld === 'inhalt') return formatInhalt(wert, stand.bedarf.find((b) => b.id === d.bedarfId)?.einheit ?? '');
  if (/^\d{4}-\d{2}-\d{2}/.test(wert)) return formatDatum(wert);
  return String(wert);
}

/** Beide Fassungen nebeneinander; ohne Vorauswahl, damit niemand versehentlich etwas verwirft */
function konflikte(liste, stand) {
  return new Promise((resolve) => {
    let antworten = null;
    const seite = (k, i, wert, titel) => {
      const d = k[wert];
      const andere = k[wert === 'lokal' ? 'fern' : 'lokal'];
      const felder = !d ? [] : Object.keys(FELD).filter((f) => f in d && (!andere || JSON.stringify(d[f]) !== JSON.stringify(andere[f])) && (andere || (d[f] && !['reihenfolge', 'bedarfId'].includes(f)))
        && !(f === 'geloeschtAm' && Boolean(d[f]) === Boolean(andere?.[f])));
      return wahl(`konflikt-${i}`, wert, titel,
        d && h('small', {}, `${d.geaendertVon ?? 'unbekanntes Gerät'}, ${zeitpunkt(d.geaendertAm)}`),
        d ? felder.map((f) => h('span', { class: 'fassung' }, `${FELD[f]}: ${feldText(f, d[f], d, stand)}`)) : h('span', { class: 'fassung' }, 'endgültig gelöscht'));
    };
    const alle = (wert, text) => h('button', { type: 'button', class: 'knopf', onclick: () => { for (const r of dlg.querySelectorAll(`input[value="${wert}"]`)) r.checked = true; } }, text);
    const dlg = dialog({
      titel: `${mehrzahl(liste.length, 'Eintrag', 'Einträge')} auf beiden Geräten geändert`,
      inhalt: [
        h('p', {}, 'Alles andere ist schon zusammengeführt. Welche Fassung soll gelten?'),
        liste.length > 1 && h('div', { class: 'aktionen' }, alle('lokal', 'Überall dieses Gerät'), alle('fern', 'Überall das andere')),
        liste.map((k, i) => {
          const d = k.lokal ?? k.fern;
          return h('fieldset', {}, h('legend', {}, `${SAMMLUNG[k.sammlung]}${k.sammlung === 'haushalt' ? '' : `: ${d.bezeichnung ?? d.name}`}`),
            seite(k, i, 'lokal', 'Dieses Gerät'), seite(k, i, 'fern', 'Anderes Gerät (Google Drive)'));
        }),
      ],
      speichernText: 'Übernehmen', abbrechenText: 'Später',
      onSpeichern() {
        const paare = liste.map((k, i) => [k.id, dlg.querySelector(`input[name="konflikt-${i}"]:checked`)?.value]);
        const fehlt = paare.filter(([, w]) => !w).length;
        if (fehlt) throw new Error(`Bitte noch ${mehrzahl(fehlt, 'Eintrag', 'Einträge')} entscheiden.`);
        antworten = new Map(paare);
      },
    });
    dlg.addEventListener('close', () => resolve(antworten));
  });
}

/* ---------- Einstellungen ---------- */

const zeile = (text, wert) => h('div', { class: 'zeile' }, h('span', { class: 'zeile-text' }, text), h('span', { class: 'zeile-wert umbruch' }, wert));

export function driveBereich(zeigeVergleich) {
  const e = abgleich.einrichtung();
  if (!abgleich.istVerbunden()) {
    return h('section', { class: 'karte' },
      h('h2', {}, 'Google Drive'),
      h('p', {}, 'Gleicht den Vorrat zwischen euren Geräten ab. Alle Geräte melden sich mit demselben Familienkonto an. Ohne Verbindung arbeitet die App normal weiter.'),
      h('button', { type: 'button', class: 'knopf knopf-primaer', onclick: richteEin }, 'Einrichten'));
  }
  const { letzter, text, offen } = abgleich.status;
  return h('section', { class: 'karte' },
    h('h2', {}, 'Google Drive'),
    h('p', { role: 'status' }, text),
    h('p', { class: 'umbruch-ganz' }, abgleich.verbundenesKonto() ? 'Verbundenes Konto: ' : 'Eingetragenes Konto (nicht angemeldet): ', h('strong', {}, abgleich.verbundenesKonto() ?? e.konto)),
    zeile('Dieses Gerät heißt', e.name),
    zeile('Zuletzt abgeglichen', letzter ? zeitpunkt(letzter) : 'noch nie'),
    zeile('Noch nicht hochgeladen', offen),
    h('div', { class: 'aktionen' },
      h('button', { type: 'button', class: 'knopf knopf-primaer', onclick: tippeAn }, 'Jetzt abgleichen'),
      h('button', { type: 'button', class: 'knopf', onclick: beiKlick(() => zeigeBackups(zeigeVergleich)) }, 'Backups ansehen'),
      h('button', { type: 'button', class: 'knopf', onclick: richteEin }, 'Einrichtung ändern'),
      h('button', { type: 'button', class: 'knopf', onclick: beiKlick(async () => {
        if (await frage({ titel: 'Verbindung trennen', text: 'Dieses Gerät gleicht dann nicht mehr ab. Alle Daten bleiben hier und in Drive erhalten.', jaText: 'Trennen' })) abgleich.trennen();
      }) }, 'Trennen')));
}

function richteEin() {
  const e = abgleich.einrichtung();
  const name = eingabe({ label: 'Name dieses Geräts', value: e.name, placeholder: 'z. B. Handy 1', maxlength: 30, hilfe: 'Steht bei Konflikten neben der Änderung. Jedes Gerät braucht einen eigenen Namen.' });
  const konto = eingabe({ label: 'Familienkonto (E-Mail-Adresse)', value: e.konto, inputmode: 'email', autocapitalize: 'none', hilfe: 'Auf allen Geräten dieselbe Adresse. Sie bleibt auf diesem Gerät.' });
  const clientId = eingabe({ label: 'Client-ID', value: e.clientId, autocapitalize: 'none', spellcheck: 'false', hilfe: 'Endet auf .apps.googleusercontent.com' });
  dialog({
    titel: 'Google Drive einrichten',
    inhalt: [name.feld, konto.feld, clientId.feld],
    speichernText: 'Speichern und anmelden',
    onSpeichern() {
      const neu = { name: name.input.value.trim(), konto: konto.input.value.trim(), clientId: clientId.input.value.trim() };
      if (!neu.name) throw new Error('Bitte dem Gerät einen Namen geben.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(neu.konto)) throw new Error('Bitte die E-Mail-Adresse des Familienkontos eingeben.');
      if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(neu.clientId)) throw new Error('Die Client-ID ist nicht vollständig. Sie endet auf .apps.googleusercontent.com.');
      abgleich.speichereEinrichtung(neu);
      tippeAn(); // läuft weiter, während sich der Dialog schließt
    },
  });
}

async function zeigeBackups(zeigeVergleich) {
  if (!abgleich.verbundenesKonto()) await abgleich.jetztAbgleichen();
  if (!abgleich.verbundenesKonto()) throw new Error(abgleich.status.text);
  const liste = await abgleich.drive.backups();
  const dlg = dialog({
    titel: 'Backups in Google Drive', speichernText: null, abbrechenText: 'Schließen',
    inhalt: liste.length ? h('ul', { class: 'liste' }, liste.map((b) => h('li', { class: 'zeile' },
      h('span', { class: 'zeile-text' }, h('strong', {}, zeitpunkt(b.zeit)), b.name.includes('vor-zusammenfuehren') && h('small', {}, 'vor einem Zusammenführen')),
      h('button', { type: 'button', class: 'knopf', onclick: beiKlick(async () => { const text = await abgleich.drive.ladeBackup(b.id); dlg.close(); await zeigeVergleich(text); }) }, 'Ansehen'))))
      : h('p', {}, 'Noch keine Backups.'),
  });
}

/** Zeile für die Übersicht */
export function abgleichZeile() {
  const { zustand, text, letzter } = abgleich.status;
  if (zustand === 'aus') return h('p', { class: 'leise' }, 'Abgleich zwischen den Geräten: ', h('a', { href: '#einstellungen' }, 'in den Einstellungen einrichten'), '.');
  return h('p', { class: 'leise' }, `Abgleich: ${text}${letzter && zustand !== 'laeuft' ? ` Zuletzt: ${zeitpunkt(letzter)}.` : ''}`);
}
