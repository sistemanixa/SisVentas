/* SisVentas - worker exclusivo de Firebase Cloud Messaging.
   Usa un alcance separado para no competir con el service worker offline. */
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyCw8Q4-fUA69iWFkDuy8qEkEcOGHOjFsto',
  authDomain: 'nixa-sisventas.firebaseapp.com',
  databaseURL: 'https://nixa-sisventas-default-rtdb.firebaseio.com',
  projectId: 'nixa-sisventas',
  storageBucket: 'nixa-sisventas.firebasestorage.app',
  messagingSenderId: '171899432710',
  appId: '1:171899432710:web:47d7d4da42c07166983887',
});

var messaging = firebase.messaging();

// El worker no puede comprobar qué cuenta sigue abierta en una ventana.
messaging.onBackgroundMessage(function () {
  return self.registration.showNotification('SisVentas', {
    body: 'Tenés una nueva notificación.',
    icon: './nixa-icon-192.png',
    badge: './nixa-icon-192.png',
    tag: 'sisventas-push',
    renotify: true,
  });
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil((async function () {
    var target = new URL('./index.html', self.location.origin);
    var windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    var existing = windows.find(function (client) { return new URL(client.url).origin === self.location.origin; });
    if (existing) {
      await existing.focus();
      existing.postMessage({ type: 'SISVENTAS_PUSH_OPEN' });
      return existing;
    }
    return self.clients.openWindow(target.href);
  })());
});
