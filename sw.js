// Service Worker for iPhone (iOS 16.4+ PWA) & Android Web Push
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || 'הזמנה חדשה באטליז רוני!';
  const options = {
    body: data.body || 'לחץ לפתיחת ההזמנה והתחלת ליקוט',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    vibrate: [300, 150, 300, 150, 400],
    requireInteraction: true,
    tag: data.orderId || 'new-order',
    data: { url: '/kds.html' }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.includes('kds') && 'focus' in client) return client.focus();
      }
      return clients.openWindow('/kds.html');
    })
  );
});
