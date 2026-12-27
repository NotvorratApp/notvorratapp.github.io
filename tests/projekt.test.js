// Prüft eigene Namen, Offline-Liste und Offline-Verhalten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const WURZEL = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const lies = (datei) => readFileSync(path.join(WURZEL, datei), 'utf8');
const imOrdner = (ordner) => readdirSync(path.join(WURZEL, ordner), { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => path.relative(WURZEL, path.join(e.parentPath, e.name)).replaceAll('\\', '/'));

const appDateien = ['index.html', 'datenschutz.html', 'manifest.webmanifest', ...['css', 'js', 'icons'].flatMap(imOrdner)];

test('eigene Namen beginnen mit „vorrat“, Port ist 8081', () => {
  assert.match(lies('js/db.js'), /DB_NAME = 'vorrat'/);
  assert.match(lies('js/db.js'), /BroadcastChannel\('vorrat-/);
  assert.match(lies('js/geraet.js'), /VORSATZ = 'vorrat-'/);
  assert.match(lies('js/sync/drive.js'), /MARKE = 'vorrat'/);
  assert.match(lies('sw.js'), /CACHE = 'vorrat-v\d+'/);
  assert.match(lies('server.js'), /PORT = 8081;/);
  const schluessel = appDateien.filter((d) => d.endsWith('.js'))
    .flatMap((d) => [...lies(d).matchAll(/localStorage\.\w+\(['"`]([^'"`]+)/g)].map((m) => m[1]));
  assert.ok(schluessel.length > 0);
  for (const s of schluessel) assert.match(s, /^vorrat-/);
});

/** Lädt sw.js in einer nachgebauten Umgebung */
function ladeServiceWorker({ cacheInhalt = {}, cacheNamen = [], fetch }) {
  const horcher = {};
  const geloescht = [];
  const hinzugefuegt = [];
  const kontext = {
    URL,
    Request: class { constructor(url) { this.url = url; } },
    fetch,
    caches: {
      open: async () => ({
        addAll: async (liste) => { hinzugefuegt.push(...liste.map((r) => r.url)); },
        match: async (req) => cacheInhalt[typeof req === 'string' ? req : `.${new URL(req.url).pathname}`],
      }),
      keys: async () => cacheNamen,
      delete: async (n) => { geloescht.push(n); },
    },
    self: {
      location: { origin: 'http://localhost:8081' },
      clients: { claim: async () => {} },
      skipWaiting: () => { kontext.uebersprungen = true; },
      addEventListener: (name, f) => { horcher[name] = f; },
    },
  };
  vm.runInNewContext(lies('sw.js'), kontext);
  const loese = async (name, event = {}) => {
    let ergebnis;
    horcher[name]({ ...event, waitUntil: (p) => { ergebnis = p; }, respondWith: (p) => { ergebnis = p; } });
    return ergebnis;
  };
  return { loese, geloescht, hinzugefuegt, kontext };
}

test('alle Programmdateien stehen im Offline-Cache, und nur vorhandene', async () => {
  const sw = ladeServiceWorker({});
  await sw.loese('install');
  assert.deepEqual([...sw.hinzugefuegt].sort(), appDateien.map((d) => `./${d}`).sort());
  assert.ok(!sw.kontext.uebersprungen, 'neue Version darf sich nicht selbst aktivieren');
  await sw.loese('message', { data: 'aktivieren' });
  assert.ok(sw.kontext.uebersprungen);
});

test('Start kommt aus dem Cache, ohne das Netz zu berühren', async () => {
  const sw = ladeServiceWorker({
    cacheInhalt: { './index.html': 'SEITE', './datenschutz.html': 'DATENSCHUTZ', './js/app.js': 'APP' },
    fetch: () => { throw new Error('Netz wurde benutzt'); },
  });
  const hole = (url, mode) => sw.loese('fetch', { request: { method: 'GET', mode, url: `http://localhost:8081${url}` } });
  assert.equal(await hole('/', 'navigate'), 'SEITE');
  assert.equal(await hole('/?x=1', 'navigate'), 'SEITE');
  assert.equal(await hole('/datenschutz.html', 'navigate'), 'DATENSCHUTZ');
  assert.equal(await hole('/js/app.js', 'cors'), 'APP');
});

test('beim Aufräumen verschwinden nur eigene alte Caches', async () => {
  const sw = ladeServiceWorker({ cacheNamen: ['vorrat-v0', 'fremde-app-v7'] });
  await sw.loese('activate');
  assert.deepEqual(sw.geloescht, ['vorrat-v0']);
});
