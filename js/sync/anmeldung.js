// Anmeldung bei Google (Google Identity Services, Token-Verfahren ohne Server und ohne Geheimnis).
// Das Token gilt etwa eine Stunde und liegt nur im Arbeitsspeicher.

const GSI_URL = 'https://accounts.google.com/gsi/client';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';

let token = null; // { wert, ablauf }

export const holeToken = () => (token && token.ablauf > Date.now() + 60000 ? token.wert : null);
export const vergissToken = () => { token = null; };

let laedt = null;
/** Das Google-Skript wird erst hier geladen, damit sein Fehlen den Start der App nie verzögert */
export function ladeGsi() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  laedt ??= new Promise((resolve, reject) => {
    const skript = document.createElement('script');
    const scheitert = () => {
      clearTimeout(uhr);
      skript.remove();
      laedt = null;
      reject(new Error('Die Google-Anmeldung lässt sich gerade nicht laden. Besteht eine Internetverbindung?'));
    };
    const uhr = setTimeout(scheitert, 10000);
    skript.src = GSI_URL;
    skript.async = true;
    skript.onload = () => { clearTimeout(uhr); resolve(); };
    skript.onerror = scheitert;
    document.head.append(skript);
  });
  return laedt;
}

/** Antwortet Google wirklich? navigator.onLine meldet auch ein WLAN ohne Internet als verbunden. */
export async function internetDa() {
  try {
    await fetch(GSI_URL, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(3000) });
    return true;
  } catch { return false; }
}

/** Öffnet das Google-Fenster. Nur aus einem Antippen heraus aufrufen, sonst blockiert es der Browser. */
export async function anmelden({ clientId, konto, kontoWaehlen = false }) {
  await ladeGsi();
  token = await new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPE, login_hint: konto, prompt: kontoWaehlen ? 'select_account' : '',
      callback: (antwort) => {
        if (antwort.error) reject(new Error(`Google-Anmeldung fehlgeschlagen (${antwort.error}).`));
        else if (!window.google.accounts.oauth2.hasGrantedAllScopes(antwort, SCOPE)) reject(new Error('Der Zugriff auf Google Drive wurde nicht erlaubt. Bitte bei der Anmeldung das Häkchen setzen.'));
        else resolve({ wert: antwort.access_token, ablauf: Date.now() + Number(antwort.expires_in ?? 3600) * 1000 });
      },
      error_callback: (fehler) => reject(new Error(fehler?.type === 'popup_closed' ? 'Die Anmeldung wurde abgebrochen.'
        : 'Das Google-Fenster konnte nicht geöffnet werden. Bitte noch einmal antippen.')),
    });
    client.requestAccessToken();
  });
}

/** Gleiche Adresse? Bei Gmail zählen Punkte und „googlemail“ nicht. */
export function gleichesKonto(a, b) {
  const norm = (x) => {
    const [name, domain] = x.trim().toLowerCase().split('@');
    return ['gmail.com', 'googlemail.com'].includes(domain) ? `${name.replaceAll('.', '')}@gmail.com` : `${name}@${domain}`;
  };
  return norm(a) === norm(b);
}
