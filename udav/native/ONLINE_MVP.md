# Сетевые батлы УДАВ

В «Пригласить друга» выбери «Тряску», «Реакцию» или «Память», создай комнату и отправь шестисимвольный код другу. Второй игрок открывает режим, который вернул сервер. Оба подтверждают готовность. После разрыва клиент восстанавливает комнату по сохранённому ID и запрашивает новый билет. Рейтинг и итог сетевой партии приходят с сервера.

## Android

Из каталога `native` собери установочный APK профилем `online`.

```sh
npx eas-cli@latest build --platform android --profile online
```

Профиль задаёт `EXPO_PUBLIC_REALTIME_ENABLED=1` и `EXPO_PUBLIC_API_URL=https://udav.ugo.si`. При выключенном флаге клиент с настроенным API URL использует совместимый `/v1/demo`. Refresh-токен Android хранится в Expo SecureStore.

Для локальной сборки с другой подписью задай `UDAV_ANDROID_SIDE_BY_SIDE=1` перед `expo prebuild`. Этот параметр задаёт имя «УДАВ Онлайн» и пакет `com.udav.app.online` для установки рядом с APK «УДАВ».

## Веб

Для локального API запусти `npm run dev` из каталога `udav`. Vite проксирует HTTP и WebSocket на `http://127.0.0.1:8080`. Другой адрес можно задать через `UDAV_API_PROXY_TARGET`. Для локального сервера добавь `http://localhost:5173` в `ALLOWED_ORIGINS`.

Для хостинга собери `npm run build` и раздавай `dist/client` по HTTPS. На том же Origin направь `/v1/` на API. Прокси должен пропускать исходный `Origin`, `Set-Cookie` и WebSocket Upgrade, в том числе для `/v1/realtime`. Зарегистрируй точный HTTPS Origin сайта в `ALLOWED_ORIGINS` бэкенда. Для браузера refresh-токен выдаётся в cookie `udav_refresh` с `HttpOnly`. На устройствах без датчика движения доступны обе раундовые игры. Для автономной веб-сборки задай `VITE_REALTIME_ENABLED=0`.

## Приёмка

Задай `UDAV_TEST_API` адресом стенда из каталога `udav` и запусти следующий сценарий на Node.js 22.23.3 или новее.

```sh
node --disable-warning=ExperimentalWarning --experimental-transform-types tests/realtime-live.mjs
```

Для запроса с веб-клиента сценарий использует `UDAV_TEST_WEB_ORIGIN`, если он задан, иначе Origin из `UDAV_TEST_API`. Тест создаёт временных гостей и комнаты. На двух физических Android-устройствах установи один APK и отдельно проверь движения телефона, экраны трёх игр и восстановление после разрыва мобильной связи.
