// Bedarfsliste: ansehen, suchen, filtern, bearbeiten und eigene Einträge anlegen.

import { aendere, fuehreAus, ladeAlles } from '../db.js';
import { h } from '../dom.js';
import { EINHEITEN, formatMenge, formatZahl, heuteIso, istZaehlbar, parseZahl } from '../format.js';
import { bedarfsStand, bestand, geltendesSoll, istAktiv, rechneSoll, sollmenge } from '../rechnen.js';
import { BEREICHE, BEREICH_HINWEISE, MERKPOSTEN_IDS } from '../startdaten.js';
import { auswahl, chips, datenGeaendert, dialog, eingabe, suchfeld, textfeld, toast } from '../ui.js';
import { ENTSCHEIDUNG, PRIORITAET, abgelaufenText, bestandText, mehrzahl, speichereMitRueckgaengig, standEtikett } from './bausteine.js';

const ART = { verbrauch: 'Verbrauch', arznei: 'Arznei', geraet: 'Gerät', material: 'Material' };
const FILTER = [['alle', 'Alle'], ...Object.entries(ENTSCHEIDUNG)];

// Suche und Filter bleiben erhalten, solange die App offen ist
const zustand = { suche: '', filter: 'alle' };

export async function zeigeBedarfsliste() {
  const { haushalt, posten, ...daten } = await ladeAlles();
  const bedarf = daten.bedarf.filter(istAktiv).sort((a, b) => a.reihenfolge - b.reihenfolge);
  const liste = h('div', {});
  const zeichne = () => liste.replaceChildren(...gruppen(bedarf, posten, haushalt));

  zeichne();
  return [
    h('a', { class: 'zurueck', href: '#einstellungen' }, '‹ Einstellungen'),
    h('h1', {}, 'Bedarfsliste'),
    h('p', { class: 'leise' }, `Sollmengen für ${mehrzahl(haushalt.personen, 'Person', 'Personen')} und ${mehrzahl(haushalt.zieltage, 'Tag', 'Tage')}. Zum Ändern einen Eintrag antippen.`),
    suchfeld('Bedarfsliste durchsuchen', zustand.suche, (w) => { zustand.suche = w; zeichne(); }),
    chips({ label: 'Nach Entscheidung filtern', optionen: FILTER, wert: zustand.filter, beiWahl: (w) => { zustand.filter = w; zeichne(); } }),
    liste,
    h('button', { type: 'button', class: 'knopf knopf-primaer', onclick: () => legeAn(bedarf) }, 'Eigenen Eintrag anlegen'),
  ];
}

function gruppen(bedarf, posten, haushalt) {
  const wort = zustand.suche.trim().toLocaleLowerCase('de');
  const treffer = bedarf.filter((b) => (zustand.filter === 'alle' || b.entscheidung === zustand.filter)
    && (!wort || `${b.name} ${b.hinweis} ${b.notiz}`.toLocaleLowerCase('de').includes(wort)));
  if (!treffer.length) return [h('p', { class: 'karte' }, 'Kein passender Eintrag.')];
  return BEREICHE.map((bereich) => {
    const eintraege = treffer.filter((b) => b.bereich === bereich);
    return eintraege.length > 0 && h('section', { class: 'karte' },
      h('h2', {}, bereich),
      BEREICH_HINWEISE[bereich] && h('p', { class: 'leise' }, BEREICH_HINWEISE[bereich]),
      h('ul', { class: 'liste' }, eintraege.map((b) => h('li', {}, eintrag(b, posten, haushalt)))));
  }).filter(Boolean);
}

function eintrag(b, posten, haushalt) {
  const da = bestand(b, posten, heuteIso());
  const abgelaufen = abgelaufenText(da, b);
  return h('button', {
    type: 'button', 'data-id': b.id, onclick: () => bearbeite(b, posten, haushalt),
    class: `zeile zeile-knopf ${b.entscheidung === 'nichtNoetig' ? 'inaktiv' : ''}`,
  },
  h('span', { class: 'zeile-text' },
    h('strong', {}, b.name),
    standEtikett(bedarfsStand(b, posten, haushalt, heuteIso())),
    h('small', {}, `${b.prioritaet} ${PRIORITAET[b.prioritaet]} · ${b.quelle}`),
    abgelaufen && h('small', {}, abgelaufen),
    b.hinweis && h('small', {}, b.hinweis),
    b.notiz && h('small', {}, `Notiz: ${b.notiz}`)),
  h('span', { class: 'zeile-wert' },
    MERKPOSTEN_IDS.includes(b.id) ? h('small', {}, bestandText(b, posten, haushalt, heuteIso()))
      : [formatMenge(sollmenge(b, haushalt), b.einheit), h('small', {}, `da ${formatZahl(da.vorhanden)}`)],
    b.sollEigen && h('small', {}, 'eigenes Soll')));
}

function bearbeite(b, posten, haushalt) {
  const merkposten = MERKPOSTEN_IDS.includes(b.id); // nur „vorhanden“, daher keine Menge
  const { typ } = b.sollStandard;
  const jeTag = typ === 'jePersonUndTag';
  const soll = eingabe({
    label: jeTag ? `Soll in ${b.einheit} je Person und Tag` : `Soll (${b.einheit})`,
    value: formatZahl(geltendesSoll(b).menge),
    inputmode: 'decimal',
  });
  const ganzzahlig = istZaehlbar(b.einheit) && !jeTag;
  const liesSoll = () => parseZahl(soll.input.value, { feld: 'Soll', ganz: ganzzahlig, min: ganzzahlig ? 1 : 0.001 });
  const ergebnis = h('p', { class: 'hinweis' });
  const standard = h('button', {
    type: 'button', class: 'knopf',
    onclick: () => { soll.input.value = formatZahl(b.sollStandard.menge); aktualisiere(); },
  }, `Zurück zum Standard (${formatMenge(b.sollStandard.menge, b.einheit)}${jeTag ? ' je Person und Tag' : ''})`);
  function aktualisiere() {
    let menge = null;
    try { menge = liesSoll(); } catch { /* wird beim Speichern gemeldet */ }
    ergebnis.textContent = menge === null ? 'Bitte eine gültige Menge eingeben.'
      : `Ergibt für den Haushalt: ${formatMenge(rechneSoll({ typ, menge }, haushalt), b.einheit)}`;
    standard.hidden = menge === b.sollStandard.menge;
  }
  soll.input.addEventListener('input', aktualisiere);
  aktualisiere();

  const name = eingabe({ label: 'Name', value: b.name, maxlength: 80 });
  const prio = auswahl({ label: 'Priorität', optionen: Object.entries(PRIORITAET).map(([w, t]) => [w, `${w} ${t}`]), wert: b.prioritaet });
  const entscheidung = auswahl({
    label: 'Entscheidung', wert: b.entscheidung,
    optionen: [['offen', 'Offen (noch nicht geprüft)'], ['gewollt', 'Brauchen wir'], ['nichtNoetig', 'Brauchen wir nicht (zählt nicht mit)']],
  });
  const notiz = textfeld({ label: 'Eigene Notiz', wert: b.notiz, hilfe: b.art === 'arznei' ? 'Bitte keine Namen von Personen oder Medikamenten.' : null });

  const dlg = dialog({
    titel: b.name,
    inhalt: [
      h('p', { class: 'leise' }, `${b.bereich} · ${ART[b.art]} · Quelle: ${b.quelle}`),
      b.hinweis && h('p', {}, b.hinweis),
      b.art === 'geraet' && h('p', {}, `Prüfen ${b.pruefintervallMonate === 1 ? 'jeden Monat' : `alle ${b.pruefintervallMonate} Monate`}: ${b.pruefaufgabe}`),
      b.eigen && name.feld,
      !merkposten && [soll.feld, ergebnis, standard], prio.feld, entscheidung.feld, notiz.feld,
    ],
    async onSpeichern() {
      const menge = merkposten ? b.sollStandard.menge : liesSoll();
      const text = name.input.value.trim();
      if (b.eigen && !text) throw new Error('Bitte einen Namen eingeben.');
      await aendere('bedarf', b.id, {
        sollEigen: menge === b.sollStandard.menge ? null : { typ, menge },
        ...(b.eigen && { name: text }),
        prioritaet: Number(prio.select.value),
        entscheidung: entscheidung.select.value,
        notiz: notiz.input.value.trim(),
      }, b.geaendertAm);
      datenGeaendert();
      toast('Gespeichert.');
    },
    weitere: b.eigen ? [{
      text: 'In den Papierkorb',
      async onclick(dlg) {
        const n = posten.filter((p) => istAktiv(p) && p.bedarfId === b.id).length;
        if (n) throw new Error(`Dazu ${n === 1 ? 'gehört' : 'gehören'} noch ${n} Posten. Bitte zuerst entnehmen oder in den Papierkorb legen.`);
        await speichereMitRueckgaengig(`${b.name}: im Papierkorb.`, [{ sammlung: 'bedarf', id: b.id, felder: { geloeschtAm: new Date().toISOString() } }]);
        dlg.close();
      },
    }] : [],
  });
  // Nach dem Schließen für Tastatur-Nutzer wieder auf denselben Eintrag
  dlg.addEventListener('close', () => setTimeout(() => document.querySelector(`[data-id="${b.id}"]`)?.focus({ preventScroll: true }), 100));
}

function legeAn(bedarf) {
  const name = eingabe({ label: 'Name', maxlength: 80 });
  const bereich = auswahl({ label: 'Bereich', optionen: BEREICHE.map((x) => [x, x]), wert: 'Sonstiges' });
  const art = auswahl({
    label: 'Art', wert: 'material', hilfe: 'Art und Einheit lassen sich später nicht mehr ändern.',
    optionen: [['verbrauch', 'Verbrauch (mit Haltbarkeit)'], ['arznei', 'Arznei (mit Verfallsdatum)'], ['geraet', 'Gerät (regelmäßig prüfen)'], ['material', 'Material (weder noch)']],
  });
  const aufgabe = eingabe({ label: 'Was ist zu prüfen?', value: 'Test', maxlength: 80 });
  const intervall = eingabe({ label: 'Prüfen alle … Monate', value: 12, inputmode: 'numeric' });
  const soll = eingabe({ label: 'Soll', value: 1, inputmode: 'decimal' });
  const einheit = auswahl({ label: 'Einheit', optionen: EINHEITEN.map((x) => [x, x]), wert: 'Stück' });
  const typ = auswahl({ label: 'Das Soll gilt', optionen: [['fest', 'insgesamt'], ['jePersonUndTag', 'je Person und Tag']], wert: 'fest' });
  const prio = auswahl({ label: 'Priorität', optionen: Object.entries(PRIORITAET).map(([w, t]) => [w, `${w} ${t}`]), wert: 2 });
  const zeigePruefung = () => { for (const f of [aufgabe, intervall]) f.feld.hidden = art.select.value !== 'geraet'; };
  art.select.addEventListener('change', zeigePruefung);
  zeigePruefung();
  dialog({
    titel: 'Eigener Eintrag',
    inhalt: [name.feld, bereich.feld, art.feld, aufgabe.feld, intervall.feld, h('div', { class: 'feld-paar' }, soll.feld, einheit.feld), typ.feld, prio.feld],
    async onSpeichern() {
      const text = name.input.value.trim();
      if (!text) throw new Error('Bitte einen Namen eingeben.');
      if (bedarf.some((b) => b.name.toLocaleLowerCase('de') === text.toLocaleLowerCase('de'))) throw new Error('Diesen Eintrag gibt es schon.');
      const geraet = art.select.value === 'geraet';
      const zaehlbar = istZaehlbar(einheit.select.value) && typ.select.value === 'fest';
      await fuehreAus([{ sammlung: 'bedarf', neu: {
        id: crypto.randomUUID(), name: text, bereich: bereich.select.value, art: art.select.value,
        pruefaufgabe: geraet ? aufgabe.input.value.trim() || 'Test' : null,
        pruefintervallMonate: geraet ? parseZahl(intervall.input.value, { feld: 'Prüfen alle … Monate', min: 1, max: 120, ganz: true }) : null,
        einheit: einheit.select.value,
        sollStandard: { typ: typ.select.value, menge: parseZahl(soll.input.value, { feld: 'Soll', ganz: zaehlbar, min: zaehlbar ? 1 : 0.001 }) },
        sollEigen: null, prioritaet: Number(prio.select.value), entscheidung: 'gewollt',
        quelle: 'eigener Eintrag', hinweis: '', notiz: '', reihenfolge: Math.max(...bedarf.map((b) => b.reihenfolge), 9000) + 1, eigen: true,
      } }]);
      datenGeaendert();
      toast('Gespeichert.');
    },
  });
}
