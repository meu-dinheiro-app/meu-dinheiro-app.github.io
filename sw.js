// Mostra a notificação e abre o aplicativo ao tocar. Não guarda nenhum dado.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let n = {}; try { n = e.data.json().notification || {}; } catch { /* aviso sem texto */ }
  e.waitUntil(self.registration.showNotification(n.title || 'Meu Dinheiro', { body: n.body || '', icon: 'icone-192.png', lang: 'pt-BR' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(c => (c[0] ? c[0].focus() : self.clients.openWindow('./'))));
});
