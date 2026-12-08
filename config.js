// ⚙️ Налаштування сайту. Це єдиний файл, який треба відредагувати.
window.APP_CONFIG = {
  // Supabase → Project Settings → API. Поки порожньо, сайт працює в ДЕМО-режимі
  // (дані зберігаються тільки в цьому браузері; підходить, щоб подивитися, як усе виглядає).
  SUPABASE_URL: "https://ceqvqlselmipenermqqp.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_Aku16AR6rxsl51V6wOcE0A_8Gm62FRV",

  // Логін "arek" перетворюється на email "arek@example.com".
  // Користувачів з такими email створюєш у Supabase → Authentication → Users.
  LOGIN_DOMAIN: "kutochok.com",

  // Як підписувати, хто що додав (ключ = логін)
  NAMES: {
    arek: "Арек",
    lina: "Ліна",
  },

  // Публічний VAPID-ключ для push-сповіщень (див. README, розділ «Сповіщення»)
  VAPID_PUBLIC_KEY: "BAK4GI68qEaZ9RUzi6hQAdCSYRe8z6KLqlJ8Q1hPW82eM0wDaHI6Yq_FmuPGBKY7QNqJVM11_jVzh9UmgNfdVd4",

  // Дата, з якої ви разом (РРРР-ММ-ДД). Порожньо = лічильник днів не показується.
  TOGETHER_SINCE: "2026-11-16",

  SITE_TITLE: "Наш куточок",
};
