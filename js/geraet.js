// Kleines Gedächtnis nur für dieses Gerät (localStorage). Wird nie abgeglichen oder gesichert.

const VORSATZ = 'vorrat-';

export const geraet = {
  lies(schluessel) {
    try { return localStorage.getItem(VORSATZ + schluessel); } catch { return null; }
  },
  schreib(schluessel, wert) {
    try { localStorage.setItem(VORSATZ + schluessel, wert); } catch { /* privater Modus */ }
  },
};

/** Name dieses Geräts, z. B. „Handy 1“ (oder null). Steht an jeder Änderung für die Konfliktabfrage. */
export const geraeteName = () => geraet.lies('geraet-name') || null;
