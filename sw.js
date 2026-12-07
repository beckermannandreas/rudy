// Service Worker: App startet auch ohne Netz; Daten puffert Firebase selbst.
// Ab 2.3 empfängt er auch Push-Nachrichten (Firebase Cloud Messaging).
try {
  self.window = {};                       // firebase-config.js schreibt nach window.RUDY_CONFIG
  importScripts('./firebase-config.js');
  const CFG = self.window.RUDY_CONFIG || {};
  delete self.window;
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
                'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
  if (CFG.firebase && CFG.vapidKey) { firebase.initializeApp(CFG.firebase); firebase.messaging(); }
} catch (e) { /* ohne Netz beim ersten Start: App läuft trotzdem, Push folgt beim nächsten Update */ }
const C = 'rudy-2.4';
const SHELL = ['./', './index.html', './firebase-config.js', './manifest.webmanifest', './icon-180.png', './icon-192.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  // eigene Dateien: erst Netz (immer aktuell), sonst Zwischenspeicher
  if (u.origin === location.origin) {
    e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); return res; })
      .catch(() => caches.match(r).then(m => m || caches.match('./index.html'))));
    return;
  }
  // Firebase-Bibliothek und Schriften: Zwischenspeicher zuerst
  if (u.hostname === 'www.gstatic.com' || u.hostname.endsWith('fonts.googleapis.com') || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); return res; })));
  }
});
