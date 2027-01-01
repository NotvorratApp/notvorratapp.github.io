// Service Worker: macht die App installierbar und vollständig offline nutzbar.
// Regel: IMMER zuerst aus dem Gerätespeicher (Cache). Das Netz wird für Programmdateien nie
// abgewartet, damit die App auch bei Empfang ohne funktionierendes Internet sofort startet.
//
// Bei JEDER Änderung an einer Programmdatei die Nummer erhöhen, sonst bleibt auf den
// Geräten die alte Version stehen.
const CACHE = 'vorrat-v19';

const APP_DATEIEN = [
  './index.html',
  './datenschutz.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/theme.js',
  './js/app.js',
  './js/daten.js',
  './js/db.js',
  './js/dom.js',
  './js/format.js',
  './js/geraet.js',
  './js/migrationen.js',
  './js/notfallliste.js',
  './js/rechnen.js',
  './js/sicherung.js',
  './js/startdaten.js',
  './js/sync/abgleich.js',
  './js/sync/ablauf.js',
  './js/sync/anmeldung.js',
  './js/sync/auto-anmeldung.js',
  './js/sync/drive.js',
  './js/sync/zusammenfuehren.js',
  './js/ui.js',
  './js/views/abgleich-ui.js',
  './js/vorratsliste.js',
  './js/views/bausteine.js',
  './js/views/bedarfsliste.js',
  './js/views/beschaffen.js',
  './js/views/bestandsaufnahme.js',
  './js/views/einstellungen.js',
  './js/views/lagerorte.js',
  './js/views/mengen-eingabe.js',
  './js/views/notfallliste.js',
  './js/views/papierkorb.js',
  './js/views/posten-dialoge.js',
  './js/views/uebersicht.js',
  './js/views/vorrat.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

// Alles oder nichts: Fehlt eine Datei, bleibt die bisherige Version aktiv.
// „reload“ umgeht den Zwischenspeicher des Browsers.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(APP_DATEIEN.map((url) => new Request(url, { cache: 'reload' })))));
});

// Die neue Version wartet, bis der Nutzer „Jetzt neu laden“ antippt.
self.addEventListener('message', (event) => {
  if (event.data === 'aktivieren') self.skipWaiting();
});

// Nur eigene alte Caches löschen: Unter derselben Adresse könnten andere Apps liegen.
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((namen) => Promise.all(namen.filter((n) => n.startsWith('vorrat-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const seite = new URL(req.url).pathname.endsWith('/datenschutz.html') ? './datenschutz.html' : './index.html';
    const treffer = await cache.match(req.mode === 'navigate' ? seite : req, { ignoreSearch: true });
    return treffer ?? fetch(req);
  })());
});
