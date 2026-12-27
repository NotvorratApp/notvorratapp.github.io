// Alles rund um einen Posten: erfassen, ansehen, entnehmen, ersetzen, prüfen.

import { fuehreAus, ladeAlles } from '../db.js';
import { h } from '../dom.js';
import { formatDatum, formatMenge, formatZahl, heuteIso, istZaehlbar, parseDatum, parseZahl } from '../format.js';
import { geltendesDatum, istAbgelaufen, istAktiv, nachEntnahme, nachFefo, plusMonate, postenMeldungen, zaehltMit } from '../rechnen.js';
import { BEREICHE, MERKPOSTEN_IDS, NOTFALLLISTE_ID } from '../startdaten.js';
import { auswahl, datenGeaendert, dialog, eingabe, geheZu, textfeld } from '../ui.js';
import { datumsName, etikett, mengenText, ortsName, sortierteOrte, speichereMitRueckgaengig } from './bausteine.js';

const datumFuerFeld = (iso) => (iso ? formatDatum(iso) : '');

/**
 * Erfassen, bearbeiten oder ersetzen.
 * vorgabe: Startwerte für das Formular (Felder eines Postens)
 * bearbeite: vorhandener Posten, der geändert wird
 * ersetze: vorhandener Posten, der beim Speichern in den Papierkorb geht
 */
export async function erfassePosten({ vorgabe = {}, bearbeite = null, ersetze = null } = {}) {
  const { bedarf, posten, lagerorte } = await ladeAlles();
  const start = { bezeichnung: '', bedarfId: '', anzahl: 1, inhalt: null, datum: null, lagerortId: null, gekauftAm: null, zuletztGeprueftAm: null, notiz: '', ...vorgabe, ...bearbeite };
  const heute = heuteIso();
  const fest = Boolean(bearbeite || ersetze); // Bedarf steht fest, sonst passen Einheit und Datum nicht mehr

  const zuBedarf = new Map(bedarf.map((b) => [b.id, b]));
  const wahl = bedarf.filter((b) => zaehltMit(b) || b.id === start.bedarfId).sort((a, b) => a.reihenfolge - b.reihenfolge);
  // Vorschläge aus früheren Posten, der neueste je Bezeichnung gewinnt
  const frueher = new Map([...posten].sort((a, b) => (a.geaendertAm < b.geaendertAm ? -1 : 1))
    .filter((p) => wahl.some((b) => b.id === p.bedarfId) && !MERKPOSTEN_IDS.includes(p.bedarfId))
    .map((p) => [p.bezeichnung.toLocaleLowerCase('de'), p]));

  const vorschlaege = h('datalist', { id: 'vorrat-vorschlaege' }, [...frueher.values()].map((p) => h('option', { value: p.bezeichnung })));
  const name = eingabe({ label: 'Bezeichnung', value: start.bezeichnung, maxlength: 100, list: 'vorrat-vorschlaege' });
  const zu = auswahl({
    label: 'Gehört zu', wert: start.bedarfId,
    optionen: [['', '– bitte wählen –'], ...BEREICHE.map((bereich) => [bereich, wahl.filter((b) => b.bereich === bereich).map((b) => [b.id, b.name])]).filter(([, l]) => l.length)],
  });
  zu.select.disabled = fest;
  const anzahl = eingabe({ label: 'Anzahl Packungen', value: formatZahl(start.anzahl), inputmode: 'numeric' });
  const inhalt = eingabe({ label: 'Inhalt je Packung', value: start.inhalt ? formatZahl(start.inhalt) : '', inputmode: 'decimal' });
  const summe = h('p', { class: 'hinweis' });
  const datum = eingabe({ label: 'Datum', value: datumFuerFeld(start.datum), placeholder: 'TT.MM.JJJJ oder MM.JJJJ', inputmode: 'numeric' });
  const datumInfo = h('small', { 'aria-live': 'polite' });
  datum.feld.append(datumInfo);
  const datumsart = auswahl({
    label: 'Art des Datums', wert: start.datumsart === 'verbrauch' ? 'verbrauch' : 'mhd',
    optionen: [['mhd', 'Mindestens haltbar bis (MHD)'], ['verbrauch', 'Zu verbrauchen bis']],
  });
  const ort = auswahl({
    label: 'Lagerort', wert: sortierteOrte(lagerorte).some((o) => o.id === start.lagerortId) ? start.lagerortId : '',
    optionen: [['', '– kein Ort –'], ...sortierteOrte(lagerorte).map((o) => [o.id, o.name])],
  });
  const geprueft = eingabe({ label: 'Zuletzt geprüft am', value: datumFuerFeld(start.zuletztGeprueftAm), placeholder: 'TT.MM.JJJJ', hilfe: 'Leer lassen, wenn noch nie geprüft.', inputmode: 'numeric' });
  const gekauft = eingabe({ label: 'Gekauft am', value: datumFuerFeld(start.gekauftAm), placeholder: 'TT.MM.JJJJ', inputmode: 'numeric' });
  const notiz = textfeld({ label: 'Notiz', wert: start.notiz });
  const hinweis = h('p', { class: 'leise' });
  const status = h('p', { class: 'leise', role: 'status' });

  const gewaehlt = () => zuBedarf.get(zu.select.value);

  function passeAn() {
    const b = gewaehlt();
    const merk = b && MERKPOSTEN_IDS.includes(b.id);
    name.feld.hidden = merk;
    anzahl.feld.hidden = merk;
    inhalt.feld.hidden = merk;
    summe.hidden = merk;
    name.input.placeholder = b?.name ?? 'z. B. Spaghetti';
    inhalt.feld.querySelector('label').textContent = `Inhalt je Packung${b ? ` (${b.einheit})` : ''}`;
    datum.feld.hidden = !b || b.art === 'material';
    datum.feld.querySelector('label').textContent = !b || b.art === 'verbrauch' ? 'Datum' : datumsName('verfall', b);
    datumsart.feld.hidden = b?.art !== 'verbrauch';
    geprueft.feld.hidden = b?.art !== 'geraet';
    hinweis.textContent = merk ? 'Nur als „vorhanden“ merken. Bitte keine Namen, Mittel oder Beträge eintragen.'
      : b?.art === 'arznei' ? 'Bitte keine Namen von Personen eintragen.' : '';
    hinweis.hidden = !hinweis.textContent;
    rechne();
  }

  const liesAnzahl = () => parseZahl(anzahl.input.value, { feld: 'Anzahl', min: 1, max: 10000, ganz: true });
  const liesInhalt = (b) => parseZahl(inhalt.input.value, { feld: 'Inhalt je Packung', ganz: istZaehlbar(b.einheit), min: istZaehlbar(b.einheit) ? 1 : 0.001 });
  function rechne() {
    const b = gewaehlt();
    summe.textContent = 'Zusammen: –';
    datumInfo.textContent = '';
    try { if (b) summe.textContent = `Zusammen: ${formatMenge(Math.round(liesAnzahl() * liesInhalt(b) * 1000) / 1000, b.einheit)}`; } catch { /* noch unvollständig */ }
    try { const d = parseDatum(datum.input.value); if (d) datumInfo.textContent = `Gilt bis ${formatDatum(d)}`; } catch { /* noch unvollständig */ }
  }

  const standardInhalt = (b) => (b && istZaehlbar(b.einheit) ? '1' : '');
  zu.select.addEventListener('change', () => { inhalt.input.value = standardInhalt(gewaehlt()); passeAn(); });
  name.input.addEventListener('input', () => {
    const p = !fest && frueher.get(name.input.value.trim().toLocaleLowerCase('de'));
    if (!p) return;
    zu.select.value = p.bedarfId;
    inhalt.input.value = formatZahl(p.inhalt);
    if (sortierteOrte(lagerorte).some((o) => o.id === p.lagerortId)) ort.select.value = p.lagerortId;
    passeAn();
  });
  for (const f of [anzahl, inhalt, datum]) f.input.addEventListener('input', rechne);
  if (!start.inhalt) inhalt.input.value = standardInhalt(gewaehlt());
  passeAn();

  function lies() {
    const b = gewaehlt();
    if (!b) throw new Error('Bitte wählen, wozu der Posten gehört.');
    const merk = MERKPOSTEN_IDS.includes(b.id);
    const d = b.art === 'material' ? null : parseDatum(datum.input.value, { feld: 'Datum' });
    const art = !d ? 'ohne' : b.art === 'verbrauch' ? datumsart.select.value : 'verfall';
    // „Noch gut bis“ gehört zum alten Datum: bei geändertem Datum verfällt es
    const gutBis = bearbeite && art === 'mhd' && d === bearbeite.datum ? bearbeite.gutBis : null;
    return {
      bedarfId: b.id,
      bezeichnung: merk ? b.name : name.input.value.trim() || b.name,
      anzahl: merk ? 1 : liesAnzahl(),
      inhalt: merk ? 1 : liesInhalt(b),
      datum: d, datumsart: art, gutBis,
      lagerortId: ort.select.value || null,
      gekauftAm: parseDatum(gekauft.input.value, { feld: 'Gekauft am', minJahr: 1950, max: heute }),
      zuletztGeprueftAm: b.art === 'geraet' ? parseDatum(geprueft.input.value, { feld: 'Zuletzt geprüft am', minJahr: 1950, max: heute }) : null,
      notiz: notiz.input.value.trim(),
    };
  }

  function schritteFuer(felder) {
    if (bearbeite) return [{ sammlung: 'posten', id: bearbeite.id, felder, stand: bearbeite.geaendertAm }];
    const schritte = [{ sammlung: 'posten', neu: { id: crypto.randomUUID(), ...felder } }];
    if (ersetze) schritte.push({ sammlung: 'posten', id: ersetze.id, felder: { geloeschtAm: new Date().toISOString() }, stand: ersetze.geaendertAm });
    // Was da ist, ist auch gewollt: damit gilt der Eintrag in der Bestandsaufnahme als geklärt
    if (gewaehlt().entscheidung !== 'gewollt') schritte.push({ sammlung: 'bedarf', id: felder.bedarfId, felder: { entscheidung: 'gewollt' } });
    return schritte;
  }

  const dlg = dialog({
    titel: bearbeite ? 'Posten bearbeiten' : ersetze ? 'Ersetzen' : 'Posten erfassen',
    inhalt: [
      ersetze && h('p', { class: 'leise' }, 'Der alte Posten kommt in den Papierkorb, der neue übernimmt die Angaben. Meist fehlt nur das neue Datum.'),
      status, vorschlaege, name.feld, zu.feld, hinweis,
      h('div', { class: 'feld-paar' }, anzahl.feld, inhalt.feld), summe,
      datum.feld, datumsart.feld, geprueft.feld, ort.feld,
      h('details', { open: Boolean(bearbeite) }, h('summary', {}, 'Weitere Angaben'), gekauft.feld, notiz.feld),
    ],
    async onSpeichern() {
      const felder = lies();
      await speichereMitRueckgaengig(`${felder.bezeichnung}: gespeichert.`, schritteFuer(felder));
    },
    weitere: fest ? [] : [{
      text: 'Speichern & nächster',
      async onclick() {
        const felder = lies();
        await fuehreAus(schritteFuer(felder));
        datenGeaendert();
        frueher.set(felder.bezeichnung.toLocaleLowerCase('de'), felder);
        if (![...vorschlaege.children].some((o) => o.value === felder.bezeichnung)) vorschlaege.append(h('option', { value: felder.bezeichnung }));
        status.textContent = `✓ Gespeichert: ${felder.bezeichnung}`;
        // Lagerort und Bedarf bleiben stehen
        for (const f of [name, datum, gekauft, geprueft, notiz]) f.input.value = '';
        anzahl.input.value = '1';
        inhalt.input.value = standardInhalt(gewaehlt());
        passeAn();
        dlg.scrollTop = 0;
        name.input.focus();
      },
    }],
  });
  if (ersetze && !datum.feld.hidden) datum.input.focus();
  return dlg;
}

/** Ansicht eines Postens mit allen Aktionen */
export async function zeigePosten(id) {
  const { haushalt, bedarf, posten, lagerorte } = await ladeAlles();
  const p = posten.find((x) => x.id === id);
  if (!p || !istAktiv(p)) return;
  const b = bedarf.find((x) => x.id === p.bedarfId);
  const heute = heuteIso();
  const meldungen = postenMeldungen(p, b, haushalt.vorwarnung, heute);
  const zuerst = ['verbrauch', 'arznei'].includes(b.art) && posten
    .filter((x) => x.bedarfId === b.id && istAktiv(x) && !istAbgelaufen(x, heute)).sort(nachFefo)[0];
  const jetzt = () => new Date().toISOString();
  const aktion = (text, tun, klasse = '') => h('button', {
    type: 'button', class: `knopf ${klasse}`,
    onclick: async () => {
      try { await tun(); dlg.close(); } catch (err) { dlg.querySelector('.dialog-fehler').textContent = err?.message ?? String(err); }
    },
  }, text);
  const aendern = (text, felder) => speichereMitRueckgaengig(text, [{ sammlung: 'posten', id, felder }]);

  const dlg = dialog({
    titel: p.bezeichnung,
    speichernText: null,
    abbrechenText: 'Schließen',
    inhalt: [
      h('p', {}, h('strong', {}, mengenText(p, b)), ` · ${ortsName(p.lagerortId, lagerorte)}`),
      p.bezeichnung !== b.name && h('p', { class: 'leise' }, `Gehört zu: ${b.name}`),
      meldungen.map((m) => h('p', {}, etikett(m, p, b))),
      p.gutBis && h('p', { class: 'leise' }, `Aufgedrucktes MHD: ${formatDatum(p.datum)}`),
      b.hinweis && h('p', { class: 'leise' }, b.hinweis),
      p.gekauftAm && h('p', { class: 'leise' }, `Gekauft am ${formatDatum(p.gekauftAm)}`),
      p.notiz && h('p', { class: 'leise' }, `Notiz: ${p.notiz}`),
      zuerst && zuerst.id !== p.id && geltendesDatum(zuerst) && geltendesDatum(zuerst) !== geltendesDatum(p)
        && h('p', { class: 'hinweis' }, `Zuerst verbrauchen: ${zuerst.bezeichnung}, ${formatDatum(geltendesDatum(zuerst))}`),
      h('div', { class: 'aktionen' },
        b.id === NOTFALLLISTE_ID && aktion('Neu drucken', () => { geheZu('uebersicht/notfallliste'); }, 'knopf-primaer'),
        b.art === 'geraet' && b.id !== NOTFALLLISTE_ID && aktion('Geprüft heute', () => aendern(`${p.bezeichnung}: heute geprüft.`, { zuletztGeprueftAm: heute }), 'knopf-primaer'),
        p.datumsart === 'mhd' && istAbgelaufen(p, heute) && aktion('Geprüft, noch gut', () => nochGut(p), 'knopf-primaer'),
        aktion('Entnommen', () => entnehme(p, b)),
        aktion('Ersetzt', () => erfassePosten({ ersetze: p, vorgabe: { ...p, datum: null, gekauftAm: heute, zuletztGeprueftAm: null } })),
        aktion('Bearbeiten', () => erfassePosten({ bearbeite: p })),
        aktion('In den Papierkorb', () => aendern(`${p.bezeichnung}: im Papierkorb.`, { geloeschtAm: jetzt() }))),
    ],
  });
}

const entnahmeSchritt = (p, n) => [{ sammlung: 'posten', id: p.id, felder: (alt) => nachEntnahme(alt, n, new Date().toISOString()) }];

async function entnehme(p, b) {
  if (p.anzahl === 1) {
    await speichereMitRueckgaengig(`${p.bezeichnung}: entnommen, jetzt im Papierkorb.`, entnahmeSchritt(p, 1));
    return;
  }
  const n = eingabe({ label: `Wie viele Packungen? (${p.anzahl} da, je ${formatMenge(p.inhalt, b.einheit)})`, value: 1, inputmode: 'numeric' });
  dialog({
    titel: `Entnommen: ${p.bezeichnung}`,
    inhalt: [n.feld, h('p', { class: 'leise' }, 'Angebrochene Packungen zählen nicht mehr zum Notvorrat.')],
    speichernText: 'Entnehmen',
    async onSpeichern() {
      const anzahl = parseZahl(n.input.value, { feld: 'Anzahl', min: 1, max: p.anzahl, ganz: true });
      await speichereMitRueckgaengig(`${p.bezeichnung}: ${anzahl} entnommen.`, entnahmeSchritt(p, anzahl));
    },
  });
}

async function nochGut(p) {
  const heute = heuteIso();
  const bis = eingabe({ label: 'Nächste Prüfung am', value: formatDatum(plusMonate(heute, 3)), inputmode: 'numeric', hilfe: 'Vorschlag: in 3 Monaten. Bis dahin zählt der Posten wieder mit.' });
  dialog({
    titel: `Noch gut: ${p.bezeichnung}`,
    inhalt: [h('p', {}, 'Verpackung dicht, Aussehen und Geruch in Ordnung? Dann hier bestätigen. Aufgeblähte oder undichte Dosen nicht öffnen und nicht probieren.'), bis.feld],
    async onSpeichern() {
      const gutBis = parseDatum(bis.input.value, { feld: 'Nächste Prüfung' });
      if (!gutBis || gutBis <= heute) throw new Error('Nächste Prüfung: Bitte ein Datum nach heute eingeben.');
      await speichereMitRueckgaengig(`${p.bezeichnung}: gut bis ${formatDatum(gutBis)}.`, [{ sammlung: 'posten', id: p.id, felder: { gutBis }, stand: p.geaendertAm }]);
    },
  });
}
