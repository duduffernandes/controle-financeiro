/* Lembretes do Controle Financeiro: o servidor manda só título e texto (sem valores). */
self.addEventListener('push', (event) => {
  let data = { title: 'Controle Financeiro', body: '' }
  try { data = event.data ? event.data.json() : data } catch { /* texto inválido: mostra o padrão */ }
  event.waitUntil(self.registration.showNotification(String(data.title).slice(0, 120), {
    body: String(data.body ?? '').slice(0, 300),
    icon: 'pwa-192.png',
    badge: 'pwa-192.png',
    tag: 'financas-lembretes',
    lang: 'pt-BR',
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL('./#/planejar?aba=contas', self.registration.scope).href
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) { c.navigate(url); return c.focus() }
    return self.clients.openWindow(url)
  }))
})
