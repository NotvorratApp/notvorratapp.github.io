// Meldet beim Antippen irgendwo in der App bei Google an, wenn die Anmeldung fehlt oder abgelaufen ist.
//
// Der Browser erlaubt das Google-Fenster nur kurz nach einem Antippen. Drei Schutzregeln:
// - Blackout: Erst prüfen, ob Google wirklich antwortet. Verbundenes WLAN allein genügt nicht.
// - Eingaben: Kein Fenster über einem offenen Formular (steckt in „darf“).
// - Abbruch: Nach einer abgebrochenen Anmeldung bleibt das Fenster eine Weile weg.

export const PAUSE_ABBRUCH = 30 * 60000;
export const PAUSE_OHNE_NETZ = 60000;

export function erzeugeAutoAnmeldung({ darf, internetDa, vorbereiten, tippenGilt, anmelden, jetzt = Date.now }) {
  let laeuft = false;
  let pauseBis = 0;
  const pausiere = (dauer = PAUSE_ABBRUCH) => { pauseBis = jetzt() + dauer; };
  const moeglich = () => jetzt() >= pauseBis && darf();

  /** Nach jedem Antippen aufrufen. Liefert true, wenn die Anmeldung geklappt hat. */
  async function beiAntippen() {
    if (laeuft || !moeglich()) return false;
    laeuft = true;
    try {
      try {
        if (!await internetDa()) throw new Error('Kein Internet');
        await vorbereiten();
      } catch {
        pausiere(PAUSE_OHNE_NETZ);
        return false;
      }
      // Inzwischen kann ein Formular offen oder das Antippen zu lange her sein: dann beim nächsten Mal
      if (!moeglich() || !tippenGilt()) return false;
      try {
        await anmelden();
        return true;
      } catch {
        pausiere();
        return false;
      }
    } finally {
      laeuft = false;
    }
  }
  return { beiAntippen, pausiere };
}
