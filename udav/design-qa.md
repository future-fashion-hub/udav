# Карточки игр и лобби на вебе. 2026-12-04

- Ориентиры — карточки действующего большого выбора игры, утверждённые панели `room-flow-v2.png` и замечание к карточкам в браузере. В компактных карточках использованы исходные иллюстрации и подчёркивания. Добавлены чёрный контур, смещённая тень и неизменные цвета трёх игр. Переключатель вместимости расположен перед карточками, второй кнопки подтверждения нет.
- В групповом лобби выровнены шапка, заголовок, плашка игры, строки игроков, статусы и кнопка готовности. В двухместном варианте сохранилось прежнее лобби.
- Во встроенном браузере осмотрены карточки, реальное лобби «Тряски» на четверых и переход к нему с карточки, локальное лобби «Памяти» на троих, дуэльное лобби, арена «Памяти» на троих и итоги «Тряски» на четверых. Переключатели доступны в `?preview=battles`.
- Попиксельное совпадение с растровым концептом отдельно не измерялось. Визуальная приёмка Android не входит в эту веб-правку.

# Комнаты на 3–4 места и дуэли. 2026-12-03

- Источник для групповых экранов — `design/four-player-mockups/room-flow-v2.png`, `gameplay-v5.png`, `victory-v4.png`, `defeat-v4.png`. Источник для дуэлей — действующие экраны ветки `codex/friendly-battle` до изменения.
- На вебе сопоставлены панели макетов и отрисованные компоненты в области 393 × 852 CSS px. Для неподдерживаемых сервером групповых «Реакции» и «Памяти» подставлены данные макетов при визуальной сверке. Приложение использует данные API. На действующем стенде проверены окно приглашения, выбор игры, поле из шести ячеек, лобби дуэли, лобби на четыре места и отдельное окно с кодом группы.
- После первой сверки выровнены карточки счёта и игровой блок «Памяти», увеличены строки итогов, выровнены шкалы, поправлены границы и отступы основной кнопки «Реакции». В игровых кнопках сохранены исходные спрайты. Заголовки, цифры и состояния отрисовываются шрифтами приложения, поэтому по форме букв, фактуре фона и декоративным штрихам видны отличия от растровых макетов. Экранные рамки и статусная строка принадлежат устройству.
- После уточнения двухместная комната сохранена как прежнее всплывающее лобби с прежними аренами и итогами. При вместимости 3–4 применяется групповой дизайн. Проверка на локальном API показала старое лобби «Батл с другом» для дуэли и «Лобби · 1 из 4» для групповой «Тряски», когда подключён только создатель.
- На сервере `709e87c` реальными REST/WebSocket-запросами пройдены все три дуэли и «Тряска» на четверых. Проверены готовность всех участников, отказ пятому игроку, переподключение, исключение после выхода и общий итог. Групповые раундовые игры подготовлены под контракт из `BACKEND_GROUP_BATTLES.md`. Физический Android и поведение датчика проверяются отдельно.

final result: blocked

Точного попиксельного совпадения с растровыми макетами не подтверждено. Визуальная приёмка Android требует устройства или эмулятора.

# Battle screen — 2026-11-06

Selected reference: exec-a0a3ba33-ba29-47ad-b5bc-4f89486f9dc4.png.
Implemented diagonal circular progress, original header, full-body generated mascot,
plain exit, no lightning or shaking-phone instruction graphic/button.

Browser capture and visual comparison intentionally omitted at the user's explicit
request not to run browser tests. User performs visual acceptance manually.
TypeScript/Vite build passed; runtime integrity passed for all 28 protected files.
Four detector/decay/parity unit tests passed. Native TypeScript checks passed.
Reference lettering, marker strokes, VS and names now use clipped original artwork;
percent numerals use locally bundled Titan One; ring geometry matches revised proportions.
Native BattleScreen and Expo DeviceMotion integration replace the previous native screen.
Technical sensor text and reconnect button have been removed from the UI.

final result: blocked

Only visual/browser QA is blocked by the user's preference; this is not a claim
that visual comparison passed. Physical device sensor behavior needs manual testing.

Latest: fixed one-viewport battle with safe header, uniform width/height scaling,
non-overlapping VS/captions. Browser build/runtime, native TypeScript and native
ESLint passed. Browser visual comparison remains intentionally unperformed.

Full native parity pass: home, ranking, profile, navigation and all sheets now
follow the browser master. Shared font binaries/icons and PNGs are used. Seven
logic/asset/catalogue tests pass; Android Metro/Hermes export passes. See
design/native-parity.md. Pixel-level comparison remains unperformed, so the visual
QA status stays blocked; compilation and asset parity are not visual QA.
