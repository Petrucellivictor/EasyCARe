/* EasyCARe — service worker de notificações push */
self.addEventListener("push", (event) => {
  let data = { title: "EasyCARe", body: "", link: "/app/notificacoes" };
  try { data = { ...data, ...event.data.json() }; } catch (_) { /* payload inválido */ }
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: "/icon.svg", data: { link: data.link } }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "/app";
  event.waitUntil(clients.openWindow(link));
});
