// Wiederverwendbare Bausteine der Oberfläche: Meldung, Dialog, Formularfelder.

import { h } from './dom.js';

let feldZaehler = 0;
let toastTimer = null;

/** Kurze Meldung unten am Bildschirm, wahlweise mit Knopf „Rückgängig“ (bleibt dann länger stehen) */
export function toast(text, rueckgaengig = null) {
  const el = document.getElementById('toast');
  const weg = () => el.classList.remove('sichtbar');
  el.replaceChildren(h('span', {}, text), rueckgaengig ? h('button', {
    type: 'button',
    onclick: async () => {
      weg();
      try { await rueckgaengig(); } catch (err) { toast(err?.message ?? String(err)); }
    },
  }, 'Rückgängig') : '');
  el.classList.add('sichtbar');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(weg, rueckgaengig ? 8000 : 3500);
}

// Zurück-Taste am Handy: Solange Dialoge offen sind, gibt es genau EINEN zusätzlichen Eintrag im
// Browser-Verlauf. „Zurück“ schließt dann den obersten Dialog, statt die App zu verlassen.
const offeneDialoge = [];
let eintragDa = false;
let raeumtAuf = false;

function sichereEintrag() {
  if (eintragDa || raeumtAuf) return;
  history.pushState({ vorratDialog: true }, '');
  eintragDa = true;
}

function merkeFuerZurueck(dlg) {
  offeneDialoge.push(dlg);
  sichereEintrag();
  dlg.addEventListener('close', () => {
    offeneDialoge.splice(offeneDialoge.indexOf(dlg), 1);
    // Kurz warten: Oft öffnet sich gleich der nächste Dialog und übernimmt den Eintrag
    setTimeout(() => {
      if (offeneDialoge.length || !eintragDa || raeumtAuf) return;
      eintragDa = false;
      raeumtAuf = true;
      history.back();
    }, 50);
  });
}

window.addEventListener('popstate', () => {
  if (raeumtAuf) {
    raeumtAuf = false;
    if (offeneDialoge.length) sichereEintrag();
    return;
  }
  eintragDa = false;
  if (offeneDialoge.length > 1) sichereEintrag();
  offeneDialoge.at(-1)?.close();
});

/** Aus einem Dialog heraus die Ansicht wechseln: erst wenn sein Verlaufseintrag aufgeräumt ist */
export async function geheZu(ansicht) {
  while (offeneDialoge.length || eintragDa || raeumtAuf) await new Promise((r) => { setTimeout(r, 30); });
  location.hash = ansicht;
}

/** Ist ein Dialog offen oder steht der Cursor in einem Feld? */
export const wirdEingegeben = () => offeneDialoge.length > 0 || Boolean(document.activeElement?.matches('input, textarea, select'));

/** Wartet, bis kein Dialog mehr offen ist: Der Abgleich tauscht nie Daten unter einem Formular aus */
export async function wennRuhig() {
  while (offeneDialoge.length) await new Promise((r) => { setTimeout(r, 300); });
}

/**
 * Dialog mit Formular. Wirft eine Aktion einen Fehler, erscheint dessen Text im Dialog,
 * und der Dialog bleibt offen.
 * speichernText null = reiner Ansichts-Dialog ohne Speichern.
 * weitere = [{ text, onclick(dlg), klasse }]: zusätzliche Knöpfe, die den Dialog nicht von selbst schließen.
 */
export function dialog({ titel, inhalt, onSpeichern, speichernText = 'Speichern', abbrechenText = 'Abbrechen', gefahr = false, weitere = [] }) {
  const fehler = h('p', { class: 'dialog-fehler', role: 'alert' });
  let laeuft = false; // verhindert doppeltes Speichern bei schnellem Tippen
  const versuche = async (aktion) => {
    if (laeuft) return;
    laeuft = true;
    fehler.textContent = '';
    try { await aktion(); } catch (err) { fehler.textContent = err?.message ?? String(err); } finally { laeuft = false; }
  };
  const form = h('form', { novalidate: true },
    h('h2', {}, titel), inhalt, fehler,
    h('div', { class: 'dialog-fuss' },
      h('button', { type: 'button', class: 'knopf', onclick: () => dlg.close() }, abbrechenText),
      weitere.map((w) => h('button', { type: 'button', class: `knopf ${w.klasse ?? ''}`, onclick: () => versuche(() => w.onclick(dlg)) }, w.text)),
      speichernText && h('button', { type: 'submit', class: `knopf ${gefahr ? 'knopf-gefahr' : 'knopf-primaer'}` }, speichernText)));
  const dlg = h('dialog', { class: 'dialog', 'aria-label': titel }, form);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (speichernText) versuche(async () => { await onSpeichern?.(); dlg.close(); });
  });
  dlg.addEventListener('close', () => dlg.remove());

  document.body.append(dlg);
  dlg.showModal();
  merkeFuerZurueck(dlg);
  return dlg;
}

/** Ja/Nein-Rückfrage. Liefert true, wenn bestätigt. */
export function frage({ titel, text, jaText, neinText = 'Abbrechen', gefahr = false }) {
  return new Promise((resolve) => {
    let ja = false;
    dialog({ titel, inhalt: h('p', {}, text), speichernText: jaText, abbrechenText: neinText, gefahr, onSpeichern: () => { ja = true; } })
      .addEventListener('close', () => resolve(ja));
  });
}

/** Meldet der App, dass sich Daten geändert haben: die aktuelle Ansicht zeichnet sich neu */
export const datenGeaendert = () => window.dispatchEvent(new Event('daten-geaendert'));

function mitBeschriftung(label, element, hilfe) {
  const id = `feld-${++feldZaehler}`;
  element.id = id;
  return h('div', { class: 'feld' }, h('label', { for: id }, label), element, hilfe && h('small', {}, hilfe));
}

/** Textfeld. Liefert { feld, input } */
export function eingabe({ label, hilfe, ...attribute }) {
  const input = h('input', { type: 'text', autocomplete: 'off', ...attribute });
  return { feld: mitBeschriftung(label, input, hilfe), input };
}

/** Mehrzeiliges Textfeld. Liefert { feld, input } */
export function textfeld({ label, hilfe, wert }) {
  const input = h('textarea', { rows: 3, maxlength: 1000 }, wert);
  return { feld: mitBeschriftung(label, input, hilfe), input };
}

/** Auswahlliste. optionen = [[wert, text], …] oder [[gruppe, [[wert, text], …]], …]. Liefert { feld, select } */
export function auswahl({ label, optionen, wert, hilfe }) {
  const option = ([w, text]) => h('option', { value: w }, text);
  const select = h('select', {}, optionen.map((o) => (Array.isArray(o[1]) ? h('optgroup', { label: o[0] }, o[1].map(option)) : option(o))));
  select.value = String(wert ?? '');
  return { feld: mitBeschriftung(label, select, hilfe), select };
}

/** Umschalter-Leiste. optionen = [[wert, text], …] */
export function chips({ label, optionen, wert, beiWahl }) {
  const leiste = h('div', { class: 'chips', role: 'group', 'aria-label': label }, optionen.map(([w, text]) => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(w === wert),
    onclick: (e) => {
      for (const c of leiste.children) c.setAttribute('aria-pressed', String(c === e.currentTarget));
      beiWahl(w);
    },
  }, text)));
  return leiste;
}

/** Suchfeld */
export const suchfeld = (label, wert, beiEingabe) => h('input', {
  type: 'search', placeholder: 'Suchen …', 'aria-label': label, value: wert, autocomplete: 'off', oninput: (e) => beiEingabe(e.target.value),
});
