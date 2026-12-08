// Supabase Edge Function «notify»: надсилає push-сповіщення.
//   morning — зранку: важливі дати (сьогодні / завтра / за тиждень) і плани на сьогодні-завтра
//   evening — увечері: нагадування про питання дня тим, хто ще не відповів
//   answer  — хтось відповів на питання дня → сповіщення другій половинці
//   wish    — хтось додав хотілку → сповіщення другій половинці
//   test    — тестове сповіщення собі (викликається з сайту, кнопка в налаштуваннях 🔔)
//
// Секрети (Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, PUSH_SECRET,
// необов'язково TOGETHER_SINCE (РРРР-ММ-ДД) і TZ_NAME (за замовчуванням Europe/Warsaw).

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const PUSH_SECRET = Deno.env.get("PUSH_SECRET") ?? "";
const TZ = Deno.env.get("TZ_NAME") ?? "Europe/Warsaw";
const TOGETHER_SINCE = Deno.env.get("TOGETHER_SINCE") ?? "";

webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@example.com",
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!,
);

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

type Sub = { id: string; endpoint: string; p256dh: string; auth: string; login: string; prefs: Record<string, boolean> | null };
type Msg = { title: string; body?: string; tag?: string; url?: string };
type ImportantDate = { title: string; date: string; kind: string; yearly: boolean };

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-push-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...cors, "Content-Type": "application/json" } });

// ---------- відправка ----------
async function allSubs(): Promise<Sub[]> {
  const { data, error } = await db.from("push_subscriptions").select("*");
  if (error) throw error;
  return data as Sub[];
}
const wants = (s: Sub, key: string) => s.prefs?.[key] !== false;

async function send(subs: Sub[], msg: Msg): Promise<number> {
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ url: "./", ...msg }),
        { TTL: 60 * 60 * 12 },
      );
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from("push_subscriptions").delete().eq("id", s.id); // пристрій відписався
      else console.error("push error", code, (e as Error).message);
    }
  }));
  return sent;
}

// ---------- дати ----------
const todayStr = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const addDays = (s: string, n: number) => {
  const d = new Date(s + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const pad = (n: number) => String(n).padStart(2, "0");
const mkDay = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(m === 2 && d === 29 && !isLeap(y) ? 28 : d)}`;
function nextOcc(d: ImportantDate, from: string) {
  if (!d.yearly) return d.date;
  const [oy, m, dd] = d.date.split("-").map(Number);
  const y = Math.max(Number(from.slice(0, 4)), oy);
  const c = mkDay(y, m, dd);
  return c < from ? mkDay(y + 1, m, dd) : c;
}
function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
const ICON: Record<string, string> = { birthday: "🎂", anniversary: "💍", holiday: "🎉", other: "⭐" };

// ---------- сценарії ----------
async function morning() {
  const t = todayStr(), tomorrow = addDays(t, 1), week = addDays(t, 7);
  const lines: string[] = [];

  const { data: dates } = await db.from("important_dates").select("title,date,kind,yearly");
  const all: ImportantDate[] = [...(dates ?? [])];
  if (TOGETHER_SINCE) all.push({ title: "Наша річниця", date: TOGETHER_SINCE, kind: "anniversary", yearly: true });
  for (const d of all) {
    const o = nextOcc(d, t);
    const when = o === t ? "Сьогодні" : o === tomorrow ? "Завтра" : o === week ? "Через тиждень" : null;
    if (!when) continue;
    const yrs = d.yearly ? Number(o.slice(0, 4)) - Number(d.date.slice(0, 4)) : 0;
    const extra = yrs > 0 ? (d.kind === "birthday" ? ` (виповнюється ${yrs})` : ` (${yrs} ${plural(yrs, "рік", "роки", "років")})`) : "";
    lines.push(`${when}: ${ICON[d.kind] ?? "⭐"} ${d.title}${extra}`);
  }

  const { data: plans } = await db.from("wishes").select("title,planned_for").eq("done", false).in("planned_for", [t, tomorrow]);
  for (const w of plans ?? []) lines.push(`${w.planned_for === t ? "Сьогодні" : "Завтра"} в планах: ${w.title}`);

  if (!lines.length) return 0;
  return send((await allSubs()).filter((s) => wants(s, "reminders")), {
    title: "Нагадування 🤎", body: lines.join("\n"), tag: "morning", url: "./#calendar",
  });
}

async function evening() {
  const { data } = await db.from("answers").select("login").eq("day", todayStr());
  const answered = new Set((data ?? []).map((a) => a.login));
  return send((await allSubs()).filter((s) => wants(s, "question") && !answered.has(s.login)), {
    title: "💬 Питання дня", body: "Ще чекає на твою відповідь", tag: "question", url: "./#questions",
  });
}

async function answer(login: string, name: string) {
  const { data } = await db.from("answers").select("login").eq("day", todayStr());
  const answered = new Set((data ?? []).map((a) => a.login));
  const subs = (await allSubs()).filter((s) => wants(s, "partner") && s.login !== login);
  let sent = 0;
  for (const s of subs) {
    sent += await send([s], {
      title: `${name} 🤫`,
      body: answered.has(s.login)
        ? "Є відповідь на питання дня. Тепер видно обидві 👀"
        : "Є відповідь на питання дня. Відповідай, щоб побачити!",
      tag: "answer", url: "./#questions",
    });
  }
  return sent;
}

async function wish(login: string, name: string, title: string) {
  return send((await allSubs()).filter((s) => wants(s, "partner") && s.login !== login), {
    title: `${name}: нова хотілка ✨`, body: title, tag: "wish", url: "./#wishes",
  });
}

async function test(req: Request) {
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user?.email) return null;
  const login = data.user.email.split("@")[0];
  return send((await allSubs()).filter((s) => s.login === login), {
    title: "Сповіщення працюють 🎉", body: "Тепер ти нічого не пропустиш 🤎", tag: "test",
  });
}

// ---------- вхід ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));

    if (body.type === "test") {
      const sent = await test(req);
      return sent === null ? json({ error: "unauthorized" }, 401) : json({ sent });
    }

    if (!PUSH_SECRET || req.headers.get("x-push-secret") !== PUSH_SECRET) return json({ error: "forbidden" }, 403);

    switch (body.type) {
      case "morning": return json({ sent: await morning() });
      case "evening": return json({ sent: await evening() });
      case "answer":  return json({ sent: await answer(body.login, body.name ?? body.login) });
      case "wish":    return json({ sent: await wish(body.login, body.name ?? body.login, body.title ?? "") });
      default:        return json({ error: "unknown type" }, 400);
    }
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
