// Datenmodell-Version und Migrationen.
//
// Jeder Datenstand trägt eine Versionsnummer. Ändert sich der Aufbau der Daten, wird
// DATENMODELL_VERSION um 1 erhöht und hier ein Schritt ergänzt:
//   { nach: 2, beschreibung: '…', migriere(daten) { …; return daten; } }
// Fehlende Schritte laufen beim Start automatisch nacheinander.

export const DATENMODELL_VERSION = 3;

export const MIGRATIONEN = [
  {
    nach: 2,
    beschreibung: 'Etappe 2: „geprüft, noch gut bis“ am Posten, Kennzeichen für eigene Bedarfseinträge',
    migriere(daten) {
      for (const p of daten.posten) p.gutBis ??= null;
      for (const b of daten.bedarf) b.eigen ??= false;
      return daten;
    },
  },
  {
    nach: 3,
    beschreibung: 'Etappe 3: Name des Geräts an jeder Änderung (für die Konfliktabfrage)',
    migriere(daten) {
      for (const liste of Object.values(daten)) if (Array.isArray(liste)) for (const d of liste) d.geaendertVon ??= null;
      return daten;
    },
  },
];

/** Bringt einen Datenstand auf die Zielversion. Das Original bleibt unverändert. */
export function migriereDaten(daten, migrationen = MIGRATIONEN, zielVersion = DATENMODELL_VERSION) {
  if (!daten || !Number.isInteger(daten.version)) throw new Error('Datenstand ohne gültige Versionsnummer.');
  if (daten.version > zielVersion) {
    throw new Error(
      `Die Daten stammen aus einer neueren App-Version (Datenversion ${daten.version}, ` +
      `diese App kennt bis ${zielVersion}). Bitte die App aktualisieren.`,
    );
  }
  let d = structuredClone(daten);
  const angewendet = [];
  while (d.version < zielVersion) {
    const schritt = migrationen.find((m) => m.nach === d.version + 1);
    if (!schritt) throw new Error(`Migration auf Version ${d.version + 1} fehlt.`);
    d = schritt.migriere(d) ?? d;
    d.version = schritt.nach;
    angewendet.push(schritt.nach);
  }
  return { daten: d, angewendet };
}
