// Zugriff auf Google Drive. Berechtigung „drive.file“: Die App sieht nur Dateien, die sie selbst angelegt hat.
//
// Ablage:  NotvorratApp/vorrat-daten.json   der gemeinsame Datenstand
//          NotvorratApp/Backups/            Sicherungen

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const MARKE = 'vorrat'; // appProperties-Schlüssel, damit die App ihre Dateien wiederfindet
const ZEITLIMIT = 20000; // auch bei Empfang ohne funktionierendes Internet nicht ewig warten

export class NichtAngemeldet extends Error {}
export class KeineVerbindung extends Error {}

/** holeToken() liefert das Zugangs-Token oder null; beiAbgelehnt() wird bei abgelaufener Anmeldung gerufen */
export function erzeugeDrive({ holeToken, beiAbgelehnt = () => {}, fetch = (...a) => globalThis.fetch(...a) }) {
  let ordnerCache = null;

  async function anfrage(url, optionen = {}, erlaubt = []) {
    const token = holeToken();
    if (!token) throw new NichtAngemeldet('Bitte bei Google anmelden.');
    let antwort;
    let inhalt;
    try {
      antwort = await fetch(url, { ...optionen, signal: AbortSignal.timeout(ZEITLIMIT), cache: 'no-store', headers: { ...optionen.headers, Authorization: `Bearer ${token}` } });
      inhalt = await antwort.text();
    } catch {
      throw new KeineVerbindung('Google ist gerade nicht erreichbar. Änderungen werden später abgeglichen.');
    }
    if (antwort.status === 401) {
      beiAbgelehnt();
      throw new NichtAngemeldet('Die Google-Anmeldung ist abgelaufen.');
    }
    if (erlaubt.includes(antwort.status)) return null;
    if (!antwort.ok) {
      let text = '';
      try { text = JSON.parse(inhalt).error.message; } catch { /* keine Erklärung */ }
      throw new Error(`Google Drive meldet einen Fehler (${antwort.status}${text ? `: ${text}` : ''}).`);
    }
    return inhalt;
  }
  const json = async (url, optionen, erlaubt) => {
    const text = await anfrage(url, optionen, erlaubt);
    return text === null ? null : JSON.parse(text);
  };
  const alsJson = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  /** Eigene Dateien einer Art suchen, älteste zuerst (so wählen alle Geräte dieselbe) */
  async function suche(art, elternId = null) {
    const bedingung = `appProperties has { key='${MARKE}' and value='${art}' } and trashed=false${elternId ? ` and '${elternId}' in parents` : ''}`;
    const dateien = [];
    let seite = '';
    do {
      const r = await json(`${API}/files?q=${encodeURIComponent(bedingung)}&fields=nextPageToken,files(id,name,createdTime,headRevisionId,size)&pageSize=200&spaces=drive${seite && `&pageToken=${encodeURIComponent(seite)}`}`);
      dateien.push(...r.files);
      seite = r.nextPageToken ?? '';
    } while (seite);
    return dateien.sort((a, b) => a.createdTime.localeCompare(b.createdTime) || a.id.localeCompare(b.id));
  }

  const findeOderLege = async (name, art, elternId = null) => (await suche(art, elternId))[0]
    ?? json(`${API}/files?fields=id`, alsJson('POST', { name, mimeType: 'application/vnd.google-apps.folder', appProperties: { [MARKE]: art }, ...(elternId && { parents: [elternId] }) }));

  async function ordner() {
    if (!ordnerCache) {
      const haupt = await findeOderLege('NotvorratApp', 'ordner');
      ordnerCache = { haupt: haupt.id, backups: (await findeOderLege('Backups', 'backup-ordner', haupt.id)).id };
    }
    return ordnerCache;
  }

  async function speichere({ id = null, name, art, elternId, text }) {
    const grenze = `vorrat-${crypto.randomUUID()}`;
    const meta = id ? {} : { name, mimeType: 'application/json', appProperties: { [MARKE]: art }, parents: [elternId] };
    const body = [`--${grenze}`, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(meta),
      `--${grenze}`, 'Content-Type: application/json; charset=UTF-8', '', text, `--${grenze}--`].join('\r\n');
    return json(`${UPLOAD}/files${id ? `/${id}` : ''}?uploadType=multipart&fields=id,headRevisionId`,
      { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${grenze}` }, body });
  }

  return {
    vergissOrdner: () => { ordnerCache = null; },

    /** Adresse des angemeldeten Kontos */
    konto: async () => (await json(`${API}/about?fields=user(emailAddress)`)).user.emailAddress,

    /** Alle Datendateien [{ id, revision }]; mehr als eine entsteht nur, wenn zwei Geräte gleichzeitig beginnen */
    datenDateien: async () => (await suche('daten')).map((d) => ({ id: d.id, revision: d.headRevisionId })),

    /** Aktueller Stand einer Datei { id, revision } oder null, wenn sie fehlt oder im Papierkorb liegt */
    async kopf(id) {
      const d = await json(`${API}/files/${id}?fields=id,headRevisionId,trashed`, {}, [404]);
      return d && !d.trashed ? { id: d.id, revision: d.headRevisionId } : null;
    },

    /** Inhalt genau einer Fassung (null, wenn Google sie schon aufgeräumt hat) */
    ladeFassung: (id, revision) => anfrage(`${API}/files/${id}/revisions/${revision}?alt=media`, {}, [403, 404]),

    /** IDs aller Fassungen, älteste zuerst */
    async fassungen(id) {
      const ids = [];
      let seite = '';
      do {
        const r = await json(`${API}/files/${id}/revisions?fields=nextPageToken,revisions(id)&pageSize=1000${seite && `&pageToken=${encodeURIComponent(seite)}`}`);
        ids.push(...r.revisions.map((x) => x.id));
        seite = r.nextPageToken ?? '';
      } while (seite);
      return ids;
    },

    /** Datendatei anlegen (id null) oder ersetzen → { id, revision } */
    async speichereDaten(id, text) {
      const d = await speichere({ id, name: 'vorrat-daten.json', art: 'daten', elternId: id ? null : (await ordner()).haupt, text });
      return { id: d.id, revision: d.headRevisionId };
    },

    speichereBackup: async (name, text) => speichere({ name, art: 'backup', elternId: (await ordner()).backups, text }),
    /** Backups [{ id, name, zeit }], neueste zuerst */
    backups: async () => (await suche('backup')).map((d) => ({ id: d.id, name: d.name, zeit: d.createdTime })).reverse(),
    ladeBackup: (id) => anfrage(`${API}/files/${id}?alt=media`),

    /** In den Drive-Papierkorb (dort 30 Tage wiederherstellbar) */
    inPapierkorb: (id) => anfrage(`${API}/files/${id}`, alsJson('PATCH', { trashed: true }), [404]),
  };
}
