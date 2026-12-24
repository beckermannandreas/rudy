// Service Worker der Tabletten-App (unabhängig von Rudy): Push anzeigen, Start ohne Netz
const C = 'tabl-1.2.0';
const SHELL = ['./', './plan.js', './scan.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', '../firebase-config.js'];
self.addEventListener('push', e => {
  let d = {};
  try { d = (e.data && e.data.json().data) || {}; } catch (err) { /* trotzdem anzeigen */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Tabletten', {
    body: d.body || 'Bitte einmal nachsehen.', icon: './icon-192.png', tag: d.tag || 'tabl'
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if (c.url.startsWith(self.registration.scope) && 'focus' in c) return c.focus();
    return clients.openWindow(self.registration.scope);
  }));
});
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  // nur eigene alte Zwischenspeicher löschen, nie die von Rudy
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('tabl-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const keep = res => { if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); } return res; };
  if (u.origin === location.origin) {
    e.respondWith(fetch(r).then(keep).catch(() => caches.match(r).then(m => m || (r.mode === 'navigate' ? caches.match('./') : Response.error()))));
  } else if (['www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(u.hostname)) {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(keep)));
  }
});
