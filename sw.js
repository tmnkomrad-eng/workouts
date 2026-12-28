const CACHE = 'trenirovki-v5';
const STATIC = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

// app.js может быть модулем с import'ами — кеш/сеть для него отдельно не кешируем содержимое,
// но при попадании в fetch он обслуживается общим правилом ниже.

// ===== ЖИВОЙ ТАЙМЕР В УВЕДОМЛЕНИИ (экран блокировки) =====
let timerData = null; // { start, tag }

self.addEventListener('message', (e) => {
    const d = e.data || {};
    if (d.type === 'TIMER_START') {
        timerData = { start: d.start, tag: d.tag || 'workout-timer' };
        showTimerNotification();
    } else if (d.type === 'TIMER_STOP') {
        timerData = null;
        self.registration.getNotifications({ tag: d.tag || 'workout-timer' })
            .then(list => list.forEach(n => n.close()));
    } else if (d.type === 'TEST_NOTIFICATION') {
        self.registration.showNotification(timerData ? '🔥 Тренировка идёт' : '🔔 Тест', {
            body: timerData ? '⏱ ' + fmt(Date.now() - timerData.start) : 'Уведомления через Service Worker работают!',
            tag: timerData ? timerData.tag : 'test-notif',
            icon: './icon-192.png',
            badge: './icon-192.png',
            silent: true,
            requireInteraction: true
        }).catch(err => notifyPage({ type: 'TIMER_NOTIF_ERR', error: String(err && err.message || err) }));
    }
});

async function showTimerNotification() {
    if (!timerData) return;
    const elapsed = fmt(Date.now() - timerData.start);
    try {
        await self.registration.showNotification('🔥 Тренировка идёт', {
            tag: timerData.tag,
            body: `⏱ ${elapsed}`,
            icon: './icon-192.png',
            badge: './icon-192.png',
            silent: true,
            requireInteraction: true,
            data: { openUrl: './' }
        });
        notifyPage({ type: 'TIMER_NOTIF_OK' });
    } catch (err) {
        console.error('showNotification failed:', err);
        notifyPage({ type: 'TIMER_NOTIF_ERR', error: String(err && err.message || err) });
    }
}

function notifyPage(msg) {
    self.clients.matchAll({ includeUncontrolled: true }).then(list => {
        list.forEach(c => c.postMessage(msg));
    }).catch(() => {});
}

function fmt(ms) {
    const s = Math.floor(ms / 1000);
    const h = String(Math.floor(s / 3600)).padStart(2, '0');
    const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const sec = String(s % 60).padStart(2, '0');
    return `${h}:${m}:${sec}`;
}

// Обновляем уведомление каждую секунду — таймер «живёт» на экране блокировки
setInterval(() => { if (timerData) showTimerNotification(); }, 1000);

self.addEventListener('notificationclick', (e) => {
    e.notification.close();
    e.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
            for (const c of list) {
                if ('focus' in c) return c.focus();
            }
            if (self.clients.openWindow) return self.clients.openWindow('./');
        })
    );
});

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(STATIC)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k !== CACHE).map(k => caches.delete(k))
  )));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Firebase-запросы всегда в сеть, не кешируем
  if (url.hostname.includes('firebase') || url.hostname.includes('gstatic')) {
    return; // network only
  }
  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request).then(r => {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match('./index.html')))
  );
});
