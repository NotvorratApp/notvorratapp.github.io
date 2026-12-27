// Gemeinsame Grundlagen zum Datenstand. Reine Funktionen ohne Datenbank und Oberfläche.

/** Alle Listen mit Nutzdaten */
export const SAMMLUNGEN = ['haushalt', 'bedarf', 'posten', 'lagerorte', 'klaerpunkte'];

/** JSON mit sortierten Schlüsseln, damit gleiche Inhalte immer gleich aussehen */
export function stabil(wert) {
  if (Array.isArray(wert)) return `[${wert.map(stabil).join(',')}]`;
  if (wert && typeof wert === 'object') {
    return `{${Object.keys(wert).filter((k) => wert[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stabil(wert[k])}`).join(',')}}`;
  }
  return JSON.stringify(wert ?? null);
}

const nachId = (liste) => new Map(liste.map((x) => [x.id, x]));

/** Sind zwei Datenstände genau gleich? Die Reihenfolge der Datensätze ist egal. */
export const gleicherStand = (a, b) => SAMMLUNGEN.every((s) => {
  if (a[s].length !== b[s].length) return false;
  const y = nachId(b[s]);
  return a[s].every((d) => y.has(d.id) && stabil(d) === stabil(y.get(d.id)));
});
