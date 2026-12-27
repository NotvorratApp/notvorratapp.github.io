// Nachgebautes Google Drive im Arbeitsspeicher, mit Versionsverlauf wie das echte.
// Beantwortet dieselben Web-Anfragen, die js/sync/drive.js stellt.

export function erzeugeFakeDrive() {
  const dateien = new Map();
  let nr = 0;
  const wolke = {
    dateien,
    konto: 'familie@example.com',
    offline: false,
    abgelaufen: false,
    /** Einmaliger Eingriff direkt vor dem Schreiben der Datendatei (für Überschneidungen) */
    vorDemSchreiben: null,
    stoereVersionsverlauf: false,
    /** Versprechen, auf das jedes Backup wartet */
    vorBackup: null,
    daten: () => [...dateien.values()].filter((f) => f.appProperties.vorrat === 'daten' && !f.trashed),
    backups: () => [...dateien.values()].filter((f) => f.appProperties.vorrat === 'backup' && !f.trashed),
  };
  const antwort = (status, inhalt) => new Response(typeof inhalt === 'string' ? inhalt : JSON.stringify(inhalt), { status });
  const kurz = (f) => ({ id: f.id, name: f.name, createdTime: f.createdTime, headRevisionId: f.fassungen.at(-1)?.id, trashed: f.trashed });
  const schreibe = (f, inhalt) => f.fassungen.push({ id: `r${++nr}`, inhalt });
  const lege = (meta) => {
    const f = { id: `f${++nr}`, trashed: false, createdTime: new Date(1.8e12 + nr * 1000).toISOString(), fassungen: [], ...meta };
    dateien.set(f.id, f);
    return f;
  };

  wolke.fetch = async (adresse, { method = 'GET', body, headers = {} } = {}) => {
    if (wolke.offline) throw new TypeError('Failed to fetch');
    if (wolke.abgelaufen || !headers.Authorization) return antwort(401, {});
    const url = new URL(adresse);
    const teile = url.pathname.replace(/^\/(upload\/)?drive\/v3\//, '').split('/');
    if (teile[0] === 'about') return antwort(200, { user: { emailAddress: wolke.konto } });
    const f = teile[1] && dateien.get(teile[1]);
    if (teile[1] && !f) return antwort(404, { error: { message: 'File not found' } });

    if (url.pathname.startsWith('/upload/')) {
      const [, meta, inhalt] = body.split(`--${headers['Content-Type'].split('boundary=')[1]}`).map((t) => t.slice(t.indexOf('\r\n\r\n') + 4).replace(/\r\n$/, ''));
      const angaben = JSON.parse(meta);
      if ((f ?? angaben).appProperties.vorrat === 'daten' && wolke.vorDemSchreiben) {
        const eingriff = wolke.vorDemSchreiben;
        wolke.vorDemSchreiben = null;
        await eingriff();
      }
      if (angaben.appProperties?.vorrat === 'backup') await wolke.vorBackup;
      const ziel = f ?? lege(angaben);
      schreibe(ziel, inhalt);
      return antwort(200, kurz(ziel));
    }
    if (teile[2] === 'revisions') {
      if (!teile[3]) return wolke.stoereVersionsverlauf ? antwort(500, {}) : antwort(200, { revisions: f.fassungen.map(({ id }) => ({ id })) });
      const fassung = f.fassungen.find((x) => x.id === teile[3]);
      return fassung ? antwort(200, fassung.inhalt) : antwort(404, {});
    }
    if (f && method === 'PATCH') { Object.assign(f, JSON.parse(body)); return antwort(200, kurz(f)); }
    if (f) return url.searchParams.get('alt') === 'media' ? antwort(200, f.fassungen.at(-1).inhalt) : antwort(200, kurz(f));
    if (method === 'POST') return antwort(200, kurz(lege(JSON.parse(body))));
    const q = url.searchParams.get('q');
    const art = /value='([^']+)'/.exec(q)[1];
    const eltern = /'([^']+)' in parents/.exec(q)?.[1];
    return antwort(200, { files: [...dateien.values()].filter((x) => !x.trashed && x.appProperties.vorrat === art && (!eltern || x.parents?.includes(eltern))).map(kurz) });
  };
  return wolke;
}
