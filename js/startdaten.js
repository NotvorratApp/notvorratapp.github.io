// Startdaten der App: Bedarf, Lagerorte, Klärpunkte und Sicherheitshinweise.
// Quellen: BBK (Bundesamt für Bevölkerungsschutz), BLE (Bundesanstalt für Landwirtschaft und Ernährung),
// Vorschlag und Schätzung ohne amtliche Quelle. Stückzahlen bei BBK sind Vorschläge.
//
// Die Kennungen (IDs) sind absichtlich FEST: Beide Geräte legen beim ersten Start dieselben
// Datensätze an. Mit zufälligen IDs stünde nach dem ersten Abgleich alles doppelt da.
// Deshalb: vorhandene Nummern nie ändern oder neu vergeben.

import { DATENMODELL_VERSION } from './migrationen.js';

/** Fester Zeitpunkt aller Startdatensätze (auf beiden Geräten gleich) */
export const START_ZEIT = '2026-12-26T00:00:00.000Z';

const startId = (nr) => `00000000-0000-4000-8000-${String(nr).padStart(12, '0')}`;
const stempel = () => ({ erstelltAm: START_ZEIT, geaendertAm: START_ZEIT, geaendertVon: null, geloeschtAm: null });

export const HAUSHALT_ID = startId(5001);

/** Dauermedikamente und Bargeld: nur „vorhanden“, ohne Menge, Betrag oder eigenen Namen */
export const BARGELD_ID = startId(1901);
export const MERKPOSTEN_IDS = [startId(1601), BARGELD_ID];

/** Bedarfseintrag „Gedruckte Notfallliste“ und die feste Kennung des Postens nach dem ersten Druck */
export const NOTFALLLISTE_ID = startId(1908);
export const NOTFALLLISTE_POSTEN_ID = startId(2908);

export const BEREICHE = [
  'Wasser', 'Lebensmittel', 'Kochen', 'Wärme', 'Strom & Licht',
  'Information', 'Hausapotheke', 'Hygiene', 'Sicherheit', 'Sonstiges',
];

/** Soll-Arten: feste Menge oder Menge je Person und Tag */
const fest = (menge) => ({ typ: 'fest', menge });
const jeTag = (menge) => ({ typ: 'jePersonUndTag', menge });

/** Arten: Geräte bringen Prüfaufgabe und Intervall in Monaten mit */
const geraet = (monate, aufgabe) => ({ art: 'geraet', pruefintervallMonate: monate, pruefaufgabe: aufgabe });
const V = { art: 'verbrauch' };
const A = { art: 'arznei' };
const M = { art: 'material' };

// Je Zeile: Nummer, Name, Soll, Einheit, Priorität, Art, Quelle, Hinweis, laut Haushalt vorhanden
const LISTE = {
  Wasser: [
    [1001, 'Trinkwasser', jeTag(2), 'l', 1, V, 'BBK', '0,5 l davon sind zum Kochen'],
    [1002, 'Wasserbehälter für Brauch- und Löschwasser', fest(4), 'Stück', 1, M, 'BBK', 'Je 20 l. Für WC, Waschen, Abwasch; getrennt vom Trinkwasser kennzeichnen'],
  ],
  Lebensmittel: [
    [1101, 'Getreideprodukte, Brot, Kartoffeln', jeTag(0.33), 'kg', 1, V, 'BLE', 'Nudeln, Reis, Haferflocken, Knäckebrot, Zwieback'],
    [1102, 'Gemüse, Hülsenfrüchte, Pilze', jeTag(0.4), 'kg', 1, V, 'BLE', 'Dose und Glas sind schon gegart und sparen Wasser und Gas'],
    [1103, 'Obst, Nüsse', jeTag(0.25), 'kg', 1, V, 'BLE', 'Konserven, Trockenobst, Nüsse'],
    [1104, 'Milch, Milchprodukte', jeTag(0.25), 'kg', 1, V, 'BLE', 'H-Milch, Hartkäse; nur Ungekühltes einplanen. 1 l Milch als 1 kg rechnen'],
    [1105, 'Eier, Fleisch, Wurst, Fisch', jeTag(0.12), 'kg', 1, V, 'BLE', 'Konserven, Dauerwurst'],
    [1106, 'Fette, Öl', jeTag(0.033), 'kg', 1, V, 'BLE', 'Speiseöl hält ungekühlt'],
    [1107, 'Salz', fest(1), 'Packung', 2, V, 'Vorschlag', ''],
    [1108, 'Zucker', fest(1), 'Packung', 2, V, 'Vorschlag', ''],
    [1109, 'Honig', fest(1), 'Packung', 2, V, 'Vorschlag', ''],
    [1110, 'Brühe', fest(1), 'Packung', 2, V, 'Vorschlag', ''],
    [1111, 'Gewürze', fest(1), 'Packung', 2, V, 'Vorschlag', ''],
    [1112, 'Kaffee, Tee', fest(2), 'Packung', 3, V, 'Vorschlag', 'Löslicher Kaffee braucht keine Maschine'],
  ],
  Kochen: [
    [1201, 'Gasgrill', fest(1), 'Stück', 1, geraet(12, 'Funktion, Schlauch'), 'BBK', 'Nur im Freien benutzen, nie in Haus, Garage oder Wintergarten', true],
    [1202, 'Reserve-Gasflasche für den Grill', fest(1), 'Stück', 1, M, 'BBK', 'Stehend, belüftet, über Erdgleiche; nie in Keller, Flur, Treppenhaus oder Schlafraum'],
    [1203, 'Camping-Gaskocher', fest(1), 'Stück', 2, geraet(12, 'Probelauf'), 'BBK', 'Für Topfgerichte sparsamer als der Grill. Nur im Freien, außer er ist ausdrücklich für innen zugelassen'],
    [1204, 'Gaskartuschen, passend zum Kocher', fest(8), 'Stück', 2, M, 'Schätzung', 'Verbrauch beim Probelauf messen und Soll anpassen'],
    [1205, 'Topf für offene Flamme', fest(1), 'Stück', 2, M, 'Vorschlag', 'Keine Kunststoffgriffe'],
    [1206, 'Pfanne für offene Flamme', fest(1), 'Stück', 2, M, 'Vorschlag', 'Keine Kunststoffgriffe'],
    [1207, 'Feuerzeug, Streichhölzer', fest(4), 'Stück', 1, M, 'BBK', ''],
    [1208, 'Dosenöffner, mechanisch', fest(2), 'Stück', 1, M, 'BBK', ''],
    [1209, 'Einweg- oder Campinggeschirr', fest(1), 'Satz', 3, M, 'BBK', 'Spart Abwaschwasser'],
  ],
  Wärme: [
    [1301, 'Specksteinofen, 8 kW', fest(1), 'Stück', 1, geraet(12, 'Probebetrieb ohne Strom'), 'BBK', 'Siehe „Zu klären“ in der Übersicht', true],
    [1302, 'Brennholz, trocken', fest(200), 'kg', 1, M, 'Schätzung', '100 bis 200 kg bei 4 bis 8 Stunden Volllast am Tag (4 kWh je kg, 80 % Wirkungsgrad)'],
    [1303, 'Anzündholz und Anzünder', fest(2), 'Packung', 1, M, 'Vorschlag', ''],
    [1304, 'Kohlenmonoxid-Melder, batteriebetrieben', fest(1), 'Stück', 1, geraet(1, 'Testknopf'), 'BBK', 'Im Raum mit dem Ofen; Austauschdatum des Herstellers eintragen'],
    [1305, 'Schlafsäcke oder warme Decken', fest(4), 'Stück', 1, M, 'BBK', 'Alle schlafen im beheizten Raum'],
    [1306, 'Warme Kleidung', fest(4), 'Satz', 2, M, 'BBK', 'Nur als Merkposten'],
  ],
  'Strom & Licht': [
    [1401, 'Taschen- oder Stirnlampen', fest(4), 'Stück', 1, geraet(6, 'Test'), 'BBK', 'Stirnlampen lassen die Hände frei'],
    [1402, 'LED-Laterne für den Wohnraum', fest(2), 'Stück', 2, geraet(6, 'Test'), 'Vorschlag', 'Sicherer als Kerzen'],
    [1403, 'Ersatzbatterien, passend zu allen Geräten', fest(1), 'Satz', 1, V, 'BBK', 'Größen beim Gerät notieren. Ein Satz je Gerät: Anzahl als Soll eintragen'],
    [1404, 'Kerzen', fest(10), 'Stück', 3, M, 'BBK', 'Nie unbeaufsichtigt'],
    [1405, 'Powerbank', fest(2), 'Stück', 1, geraet(3, 'laden'), 'BBK', ''],
    [1406, 'Kfz-Ladegerät für Handys', fest(1), 'Stück', 2, M, 'Vorschlag', 'Motor nie in der Garage laufen lassen'],
    [1407, 'Powerstation, 500 bis 1.000 Wh', fest(1), 'Stück', 3, geraet(3, 'laden'), 'Vorschlag', 'Für Licht, Handys, Radio. Vor dem Kauf „Zu klären“ Punkt 3 lesen'],
    [1408, 'Faltbares Solarmodul zur Powerstation', fest(1), 'Stück', 3, geraet(12, 'Test'), 'Vorschlag', 'Bringt im Winter wenig'],
  ],
  Information: [
    [1501, 'Radio mit Kurbel, Solar oder Batterie', fest(1), 'Stück', 1, geraet(6, 'Test'), 'BBK', 'Wichtigste Informationsquelle, wenn das Mobilfunknetz ausfällt'],
    [1502, 'Telefonliste auf Papier', fest(1), 'Stück', 1, geraet(12, 'aktualisieren'), 'BBK', ''],
    [1503, 'Warn-App auf allen Handys', fest(1), 'Stück', 1, M, 'BBK', 'z. B. NINA'],
    [1504, 'Notizblock und Stift', fest(1), 'Stück', 3, M, 'BBK', ''],
  ],
  Hausapotheke: [
    [1601, 'Persönliche Dauermedikamente', fest(1), 'Stück', 1, A, 'BBK', 'Merkposten ohne Namen der Person oder des Mittels. Vorhanden heißt: reicht für alle Zieltage, mindestens 10 Tage'],
    [1602, 'Schmerz- und fiebersenkende Mittel', fest(2), 'Packung', 1, A, 'BBK', 'Für die Kinder geeignete Mittel mit der Apotheke klären'],
    [1603, 'Mittel gegen Durchfall', fest(1), 'Packung', 1, A, 'BBK', ''],
    [1604, 'Mittel gegen Übelkeit und Erbrechen', fest(1), 'Packung', 1, A, 'BBK', ''],
    [1605, 'Elektrolyte', fest(1), 'Packung', 1, A, 'BBK', ''],
    [1606, 'Erkältungsmittel', fest(1), 'Packung', 2, A, 'BBK', ''],
    [1607, 'Abschwellende Nasentropfen', fest(1), 'Packung', 2, A, 'BBK', ''],
    [1608, 'Wund- und Hautdesinfektion', fest(1), 'Packung', 1, A, 'BBK', ''],
    [1609, 'Pflaster und Verbandmaterial', fest(1), 'Satz', 1, A, 'BBK', ''],
    [1610, 'Verbandtuch für Brandwunden', fest(2), 'Stück', 1, A, 'BBK', 'Kochen und Heizen mit Feuer erhöht das Risiko'],
    [1611, 'Brand-, Wund- und Heilsalbe', fest(1), 'Packung', 2, A, 'BBK', ''],
    [1612, 'Mittel gegen Sonnenbrand und Insektenstiche', fest(1), 'Packung', 3, A, 'BBK', ''],
    [1613, 'Gel für Sportverletzungen', fest(1), 'Packung', 3, A, 'BBK', ''],
    [1614, 'Fieberthermometer', fest(1), 'Stück', 1, geraet(12, 'Test'), 'BBK', ''],
    [1615, 'Pinzette', fest(1), 'Stück', 2, M, 'BBK', ''],
    [1616, 'Schere', fest(1), 'Stück', 2, M, 'BBK', ''],
    [1617, 'Kühlkompresse', fest(2), 'Stück', 3, M, 'BBK', 'Sofortkompressen brauchen keinen Gefrierschrank'],
    [1618, 'Einmalhandschuhe', fest(1), 'Packung', 2, M, 'BBK', ''],
  ],
  Hygiene: [
    [1701, 'Toilettenpapier', fest(10), 'Rolle', 1, M, 'BBK', ''],
    [1702, 'Stabile Müllbeutel, auch für die Toilette', fest(40), 'Stück', 1, M, 'BBK', ''],
    [1703, 'Campingtoilette', fest(1), 'Stück', 2, M, 'BBK', 'Falls kein Wasser zum Spülen da ist'],
    [1704, 'Seife, Zahnpasta, Zahnbürsten', fest(1), 'Satz', 1, M, 'BBK', 'Ein Satz für 4 Personen'],
    [1705, 'Hygieneartikel (Periode, Rasur)', fest(1), 'Satz', 1, M, 'BBK', ''],
    [1706, 'Feuchttücher', fest(6), 'Packung', 1, M, 'BBK', 'Ersetzen Waschwasser'],
    [1707, 'Handdesinfektion', fest(2), 'Packung', 2, V, 'BBK', ''],
    [1708, 'Haushaltspapier', fest(4), 'Rolle', 2, M, 'BBK', ''],
    [1709, 'Waschmittel', fest(1), 'Packung', 3, M, 'BBK', ''],
    [1710, 'Haushaltshandschuhe', fest(1), 'Packung', 3, M, 'BBK', ''],
  ],
  Sicherheit: [
    [1801, 'Rauchmelder', fest(1), 'Stück', 1, geraet(12, 'Testknopf'), 'BBK', 'Anzahl in der App eintragen: 1 je Schlafraum, Kinderzimmer, Rettungsweg'],
    [1802, 'Feuerlöscher oder Löschspray', fest(1), 'Stück', 1, geraet(24, 'Wartung'), 'BBK', 'Wartungsdatum auf dem Gerät beachten'],
    [1803, 'Atemschutzmasken', fest(4), 'Stück', 3, M, 'BBK', ''],
    [1804, 'Arbeitshandschuhe', fest(2), 'Stück', 2, M, 'BBK', ''],
    [1805, 'Schutzhelm', fest(4), 'Stück', 3, M, 'BBK', ''],
  ],
  Sonstiges: [
    [1901, 'Bargeld in kleinen Scheinen', fest(1), 'Stück', 1, M, 'BBK', 'Nur „vorhanden“, kein Betrag in der App. Kartenzahlung und Automaten fallen aus'],
    [1902, 'Dokumentenmappe', fest(1), 'Stück', 1, geraet(12, 'aktualisieren'), 'BBK', ''],
    [1903, 'Taschenmesser oder Multitool', fest(1), 'Stück', 2, M, 'BBK', ''],
    [1904, 'Gewebeband', fest(1), 'Stück', 3, M, 'Vorschlag', ''],
    [1905, 'Schnur', fest(1), 'Stück', 3, M, 'Vorschlag', ''],
    [1906, 'Plane', fest(1), 'Stück', 3, M, 'Vorschlag', ''],
    [1907, 'Notgepäck (Rucksack je Person)', fest(4), 'Stück', 3, geraet(12, 'Inhalt prüfen'), 'BBK', 'Für den Fall, dass ihr das Haus verlassen müsst'],
    [1908, 'Gedruckte Notfallliste aus dieser App', fest(1), 'Stück', 1, geraet(6, 'neu drucken'), 'Vorschlag', 'Falls die Handys leer sind'],
  ],
};

/** Müssen in der App und auf dem Ausdruck vollständig stehen; nicht kürzen. */
export const SICHERHEITSHINWEISE = [
  'Gasgrill und Campingkocher nur im Freien. Kohlenmonoxid ist unsichtbar, geruchlos und tödlich.',
  'Gasflaschen nie in Räumen unter Erdgleiche lagern: Flüssiggas ist schwerer als Luft und sammelt sich am Boden.',
  'Ofen nur mit freiem Abzug und funktionierendem CO-Melder betreiben.',
  'Bei CO-Alarm, Kopfschmerzen, Schwindel oder Übelkeit: sofort alle ins Freie, dann 112.',
];

/** Allgemeine Anmerkungen aus der Startliste, je Bereich */
export const BEREICH_HINWEISE = {
  Lebensmittel: 'Die Mengen gelten für Erwachsene mit 2.200 kcal; Jugendliche können mehr brauchen. Etwa ein Drittel sollte ohne Kochen essbar sein (Vorschlag), falls der Grill bei Sturm nicht nutzbar ist.',
  Kochen: 'Backofen und Herd laufen mit Strom und zählen nicht zum Notvorrat.',
};

const KLAERPUNKTE = [
  [4001, 'Läuft der Specksteinofen ohne Strom?', 'Hat er eine elektrische Luftsteuerung, eine Wassertasche mit Pumpe oder hängt er an einem Unterdruckwächter bzw. einer Lüftungsanlage? → Schornsteinfeger fragen, danach Probebetrieb.'],
  [4002, 'Steht der Ofen so, dass alle vier im selben Raum schlafen können?', ''],
  [4003, 'Kann die Gasheizung mit Notstrom laufen?', 'Nur über eine fest installierte Lösung vom Fachbetrieb (Heizung und Elektro). Nie selbst anschließen und nie Strom über eine Steckdose ins Hausnetz einspeisen. Voraussetzung ist, dass weiter Gas ankommt. → vor dem Kauf einer Powerstation klären.'],
  [4004, 'Kommt bei Stromausfall noch Wasser aus der Leitung und läuft das Abwasser ab?', '→ Wasserversorger fragen; Hebeanlage im Haus?'],
];

const LAGERORTE = [[3001, 'Küche'], [3002, 'Vorratsraum'], [3003, 'Garage'], [3004, 'Außenbereich']];

/** Kompletter Startbestand (ohne Versionsnummer), bei jedem Aufruf neu erzeugt */
export function erzeugeStartdaten() {
  const bedarf = [];
  const posten = [];
  for (const bereich of BEREICHE) {
    for (const [nr, name, soll, einheit, prioritaet, art, quelle, hinweis, vorhanden] of LISTE[bereich]) {
      bedarf.push({
        id: startId(nr), name, bereich,
        pruefaufgabe: null, pruefintervallMonate: null, ...art,
        einheit,
        sollStandard: { ...soll },
        sollEigen: null, // eigene Menge des Nutzers; null = Standard gilt
        prioritaet,
        entscheidung: vorhanden ? 'gewollt' : 'offen',
        quelle, hinweis,
        notiz: '', // eigene Anmerkung; der Hinweis selbst bleibt immer stehen
        reihenfolge: nr,
        eigen: false, // true = vom Nutzer angelegt
        ...stempel(),
      });
      if (vorhanden) {
        posten.push({
          id: startId(nr + 1000), bedarfId: startId(nr), bezeichnung: name,
          anzahl: 1, inhalt: 1, datum: null, datumsart: 'ohne', gutBis: null,
          lagerortId: null, gekauftAm: null, notiz: '', zuletztGeprueftAm: null,
          ...stempel(),
        });
      }
    }
  }
  return {
    haushalt: [{
      id: HAUSHALT_ID, personen: 4, zieltage: 10,
      vorwarnung: { baldTage: 30, demnaechstTage: 90, pruefungTage: 30 },
      ...stempel(),
    }],
    bedarf,
    posten,
    lagerorte: LAGERORTE.map(([nr, name], i) => ({ id: startId(nr), name, reihenfolge: i + 1, ...stempel() })),
    klaerpunkte: KLAERPUNKTE.map(([nr, frage, hinweis], i) => ({
      id: startId(nr), frage, hinweis, ergebnis: '', erledigtAm: null, reihenfolge: i + 1, ...stempel(),
    })),
  };
}

/** Ein frischer Datenstand mit der Startliste */
export const startStand = () => ({ version: DATENMODELL_VERSION, ...erzeugeStartdaten() });
