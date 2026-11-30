// ORAEL Service Worker — Handles Web Push & interactive notification actions
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'ORAEL Reminder',
    body: 'You have an upcoming scheduled activity.',
    url: '/',
    tag: 'orael-reminder',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag || 'orael-reminder',
      icon: '/orael-icon.svg',
      badge: '/orael-icon.svg',
      data: { url: payload.url || '/', occurrenceId: payload.occurrenceId },
      actions: [
        { action: 'open', title: 'Open ORAEL' },
      ],
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsArr) => {
      for (const client of clientsArr) {
        if ('focus' in client) {
          client.postMessage({
            type: 'ORAEL_NOTIFICATION_CLICK',
            url: targetUrl,
            occurrenceId: event.notification.data?.occurrenceId ?? null,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
