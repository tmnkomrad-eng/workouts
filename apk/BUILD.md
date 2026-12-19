# Сборка APK из PWA

## Вариант A (рекомендуется): PWABuilder — сохраняет Service Worker и уведомления
1. Убедитесь, что сайт работает по HTTPS и манифест доступен (проверено).
2. Откройте https://www.pwabuilder.com/packages?os=android
3. Введите URL сайта -> Download Package (Android).
4. Получите zip с Android Studio проектом -> Build > Build APK(s).
   Либо выберите вариант "Signed APK" если сервис предлагает онлайн-сборку.
5. Итог: TWA-приложение (оболочка Chrome) — таймер на экране блокировки продолжает работать.

## Вариант B: PWABuilder -> публикация в Google Play (AAB)
Тот же сервис позволяет подписать и подготовить .aab для загрузки в Play Market.

## Вариант C: Bubblewrap CLI (если хотите полностью свой пакет)
npm i -g @bubblewrap/cli
bubblewrap update --manifest-url https://ВАШ_САЙТ/manifest.json
bubblewrap build
Требует установленный JDK 17+ и Android SDK.

## Примечание про Capacitor
Capacitor (WebView) НЕ запускает Service Worker так же, как Chrome;
уведомления на экране блокировки пришлось бы делать нативным плагином.
Не рекомендуется, пока уведомления работают через TWA.
