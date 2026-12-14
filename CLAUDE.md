# «Наш куточок» — контекст проєкту

Приватний сайт-застосунок для двох: Арек (`arek`) і Ліна (`lina`). Мова інтерфейсу й спілкування — українська.

- Сайт: https://ponikrad.github.io/nash-kutochok/ (GitHub Pages з гілки `main`, корінь репозиторію)
- Бекенд: Supabase, проєкт `ceqvqlselmipenermqqp` (регіон eu-west-1, Free plan)
- Встановлюється на телефон як PWA (обоє на Android, через Chrome)

## Стек і принципи
- Чистий HTML/CSS/JS без збірки й фреймворків: `index.html`, `style.css`, `app.js`, `config.js`, `sw.js`.
- `@supabase/supabase-js@2` з jsDelivr (глобальний `supabase`).
- Шрифти Google: **Manrope** (інтерфейс) і **Caveat** (рукописні заголовки, крейда на дошці, підписи полароїдів, спогади). Обидва з кирилицею. Не брати шрифти без кирилиці (наприклад, Fraunces).
- Mobile-first. Мобільна версія діє до `max-width: 760px`: вкладки стають нижньою панеллю. Деякі Android мають в'юпорт ширше за 560px, тому поріг саме такий.
- **Жодного червоного кольору** (Ліна його не любить). Палітра бежево-кавова, токени лежать у `:root` у `style.css`: `--bg`, `--paper`, `--foam`, `--line`, `--latte`, `--roast`, `--espresso`, `--chalk`, `--sage`, `--muted`. Для «здійснено» колір шавлії, не зелено-червоний.
- Вечірня тема: `html[data-theme="dark"]`. Режим «Авто» вмикає її з 20:00 до 7:00, вибір зберігається в `localStorage.theme`. Вона ставиться інлайн-скриптом у `<head>` до рендеру, разом із `meta theme-color`.
- Демо-режим: якщо в `config.js` порожній `SUPABASE_ANON_KEY`, усе працює на `localStorage` (`demoApi` в `app.js`). Так зручно тестувати локально.

## Файли
| Файл | Що там |
|---|---|
| `config.js` | URL Supabase, publishable key, `LOGIN_DOMAIN: "kutochok.com"` (логін `arek` → `arek@kutochok.com`), `NAMES`, `VAPID_PUBLIC_KEY`, `TOGETHER_SINCE: "2026-11-16"` |
| `app.js` | Уся логіка: шар даних (`demoApi` / `sbApi` з `list/insert/update/remove`, фото, push, профіль), рендер вкладок, модалки, дошка, хом'ячок, тема, встановлення PWA, налаштування |
| `style.css` | Дизайн-система «кавова дошка», вечірня тема, мобільний брейкпойнт унизу файлу |
| `sw.js` | Service worker: network-first з `cache: "no-cache"`, обробка push і кліків по сповіщеннях. **При кожному релізі піднімати `CACHE = "kutochok-vN"`** (зараз v13) |
| `manifest.webmanifest`, `icons/` | PWA: іконки 192/512/maskable, apple-touch, badge-96 для статус-бару |
| `supabase/schema.sql` | Таблиці, RLS, бакет фото, GRANT-и. Ідемпотентний, можна запускати повторно |
| `supabase/push.sql` | Шаблон: pg_net + pg_cron + Vault + тригер на хотілки. Готова версія з секретом **не в репо** |
| `supabase/functions/notify/index.ts` | Edge Function для push-сповіщень |

## Функції
- **Хотілки**: категорії (`active`, `food`, `trips`, `culture`, `home`, `other`), статуси «Хочемо / Здійснили / Усі», меню «⋯» з діями (дата, спогад, дата здійснення, видалити), аватарки авторів (у себе коричнева, в іншого шавлієва).
- **Дошка** (вгорі вкладки хотілок): привітання за часом доби, до 3 найближчих планів і важливих дат, лічильники (днів разом / хочемо / здійснили), кубик «Не знаємо, що робити».
- **Хом'ячок 🐹**: коли планів немає, на дошці грає SVG-сценка. Сірий джунгарик з білим пузиком (у Ліни такий): біжить у колесі → стрибок → медова паличка → «хрум!» → назад, по колу. Фази задає `startPet()` в `app.js`, рух через CSS-класи `run/walk/nibble/hopping`, пухнасте хутро через SVG-фільтри `hFuzz` / `hBlend`. Ім'я хом'ячка поки невідоме.
- **Спогади**: коли хотілку виконано, з'являється модалка «Як це було?» (дата здійснення, текст, фото). Фото пишуться в `photos` з `wish_id` і показуються також в альбомі.
- **Календар**: місячна сітка, плани (`wishes.planned_for`), важливі дати (`important_dates`, щорічні), «Найближчі плани».
- **Кіно**: таблиця `media`, статуси want / watching / watched, прогрес серіалу, оцінки кожного в `ratings` jsonb (`{"arek": 5}`).
- **Фото**: полароїди. Фото стискаються до 1800px JPEG і лежать у приватному бакеті `photos` (signed URLs на 6 год).
- **⚙️ Налаштування**: ім'я (`user_metadata.display_name`, оновлює `author_name` на старих записах), тема, встановлення (інструкції або QR на десктопі), сповіщення, пароль, вихід.
- **🔔 Push**: працює (перевірено на Android). Налаштування по пристрою в `push_subscriptions.prefs` (`reminders`, `partner`).
- Прибрано за бажанням користувача: «питання дня» і нагадування «N місяців разом».

## Supabase: важливе
- Таблиці: `wishes`, `photos`, `media`, `important_dates`, `push_subscriptions`. RLS: усе відкрито для `authenticated`, `push_subscriptions` тільки свої рядки.
- У проєкті **вимкнено** «Grant API access to new tables automatically». Тому кожну нову таблицю треба явно відкрити через `GRANT` для `authenticated` **і для `service_role`** (інакше Edge Function отримує помилку 42501).
- Auth: Email-провайдер увімкнено, реєстрацію вимкнено, Confirm email вимкнено. Користувачів створюють вручну в Dashboard.
- Edge Function `notify`: Verify JWT вимкнено, доступ перевіряється через заголовок `x-push-secret`. Тип `test` перевіряє JWT користувача. Секрети: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_SECRET`, необов'язково `SERVICE_KEY` і `TOGETHER_SINCE`. Типи запитів: `morning` (cron `0 7 * * *` UTC), `wish` (тригер на insert у `wishes`), `test`.
- Адреса функції й секрет лежать у Vault (`notify_url`, `push_secret`), їх викликає `public.call_notify(jsonb)`.
- **Ніколи не комітити** приватний VAPID-ключ, `PUSH_SECRET`, secret/service_role ключі. Репозиторій публічний. Publishable key і VAPID public key комітити можна.

## Деплой
`git push` у `main` → GitHub Pages за ~1–2 хв. Застосунок сам підхоплює нову версію: SW з `updateViaCache: "none"`, `reg.update()` при поверненні у вкладку, перезавантаження на `controllerchange`. Не забудь підняти версію кешу в `sw.js`.

### Якщо сесія може пушити лише у свою гілку (Claude Code у хмарі)
GitHub Pages публікує **тільки `main`**. Тому: закоміть у свою гілку (`claude/...`), запушь її і відкрий PR у `main` (`gh pr create --base main`). Потім дай Ареку посилання на PR, щоб він його змерджив. Поки PR не злитий, на сайті нічого не зміниться. Не кажи «задеплоєно», доки зміни не в `main`.

## Як тестувати локально
`python3 -m http.server` у корені + Playwright. Для демо-режиму підміняй `config.js` з порожнім ключем, дані будуть у `localStorage`. Дивитися на мобільній ширині (~390px): перевіряти, що `document.documentElement.scrollWidth === innerWidth`, бо раніше поле дати на Android розпирало сторінку.

### У хмарній сесії (без доступу до CDN)
- `cdn.jsdelivr.net` і `fonts.googleapis.com` там заблоковані. Демо-режим це не ламає: при порожньому ключі `app.js` не викликає `supabase-js`, тож помилка завантаження скрипта ні на що не впливає.
- Без Google Fonts скриншоти рендеряться запасними шрифтами. Щоб бачити справжній вигляд, постав `@fontsource-variable/manrope` і `@fontsource-variable/caveat` з npm і через `page.route` підміни запит до `fonts.googleapis.com/css` на локальний CSS з `@font-face`, який вказує на ці `.woff2`.
- QR-код у налаштуваннях вантажиться з jsDelivr (`qrcode-generator@1.4.4`). У тесті його можна віддати з npm-пакета через `page.route`.
- Реальний Supabase з хмари недоступний. Вхід, базу і push перевіряє Арек на своєму телефоні.

## Відомі нюанси
- Firefox на Android ігнорує динамічний `theme-color`. Chrome підхоплює, тому застосунок ставили через Chrome.
- Системну смужку жестів унизу сайт не контролює.
- Поля `type="date"` на Android мають внутрішню мінімальну ширину. У гридах потрібен `min-width: 0`.

## Ідеї на потім (обговорені)
- Таймлайн стосунків і карта місць, зробити разом.
- Банка записок одне одному, wishlist подарунків з таємним «я куплю», скарбничка на мрію.
- Підписати хом'ячка на ім'я, коли Арек скаже, як його звуть.
