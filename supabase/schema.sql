-- Виконай цей скрипт у Supabase → SQL Editor → New query → Run.
-- Його можна запускати повторно: він нічого не зламає і просто додасть те, чого ще немає.

-- ===== Хотілки =====
create table if not exists public.wishes (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  note        text,
  category    text not null default 'other',
  done        boolean not null default false,
  done_at     timestamptz,
  author_name text,
  created_by  uuid default auth.uid() references auth.users on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.wishes add column if not exists planned_for date;   -- календар побачень
alter table public.wishes add column if not exists memory_text text;   -- спогад

-- ===== Фотоальбом =====
create table if not exists public.photos (
  id          uuid primary key default gen_random_uuid(),
  path        text not null,
  caption     text,
  taken_on    date,
  author_name text,
  created_by  uuid default auth.uid() references auth.users on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.photos add column if not exists wish_id uuid references public.wishes(id) on delete set null;

-- ===== Фільми і серіали =====
create table if not exists public.media (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  kind        text not null default 'movie' check (kind in ('movie', 'series')),
  status      text not null default 'want'  check (status in ('want', 'watching', 'watched')),
  note        text,
  progress    text,                         -- напр. S2E5
  ratings     jsonb not null default '{}',  -- {"arek": 5, "...": 4}
  watched_at  timestamptz,
  author_name text,
  created_by  uuid default auth.uid() references auth.users on delete set null,
  created_at  timestamptz not null default now()
);

-- ===== Важливі дати =====
create table if not exists public.important_dates (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  date        date not null,
  kind        text not null default 'other' check (kind in ('birthday', 'anniversary', 'holiday', 'other')),
  yearly      boolean not null default true,
  author_name text,
  created_by  uuid default auth.uid() references auth.users on delete set null,
  created_at  timestamptz not null default now()
);

-- ===== Push-сповіщення (підписки пристроїв) =====
create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  login       text not null,
  prefs       jsonb not null default '{"reminders": true, "partner": true}',
  user_agent  text,
  author      uuid not null default auth.uid() references auth.users on delete cascade,
  created_at  timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "own devices" on public.push_subscriptions;
create policy "own devices" on public.push_subscriptions for all to authenticated
  using (author = auth.uid()) with check (author = auth.uid());

-- ===== Доступ тільки для залогінених (тобто для вас двох) =====
alter table public.wishes enable row level security;
alter table public.photos enable row level security;
alter table public.media  enable row level security;

drop policy if exists "only us" on public.wishes;
create policy "only us" on public.wishes for all to authenticated using (true) with check (true);
drop policy if exists "only us" on public.photos;
create policy "only us" on public.photos for all to authenticated using (true) with check (true);
drop policy if exists "only us" on public.media;
create policy "only us" on public.media  for all to authenticated using (true) with check (true);

alter table public.important_dates enable row level security;
drop policy if exists "only us" on public.important_dates;
create policy "only us" on public.important_dates for all to authenticated using (true) with check (true);

-- Питання дня прибрали: видаляємо їхню таблицю і функції, якщо вони були створені раніше
drop table if exists public.answers cascade;
drop function if exists public.i_answered(date);
drop function if exists public.who_answered(date);

-- ===== Доступ до таблиць через API =====
-- Явно відкриваємо таблиці для залогінених (на випадок, якщо в проєкті вимкнено
-- «Grant API access to new tables automatically»). Анонімам — нічого.
-- Що саме видно, все одно вирішують політики RLS вище.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.wishes, public.photos, public.media, public.important_dates,
  public.push_subscriptions
to authenticated;
revoke all on
  public.wishes, public.photos, public.media, public.important_dates,
  public.push_subscriptions
from anon;
-- Функція сповіщень працює від імені service_role
grant usage on schema public to service_role;
grant select, insert, update, delete on
  public.wishes, public.photos, public.media, public.important_dates,
  public.push_subscriptions
to service_role;

-- ===== Приватне сховище для фото =====
insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do nothing;

drop policy if exists "photos read"   on storage.objects;
drop policy if exists "photos upload" on storage.objects;
drop policy if exists "photos delete" on storage.objects;
create policy "photos read"   on storage.objects for select to authenticated using (bucket_id = 'photos');
create policy "photos upload" on storage.objects for insert to authenticated with check (bucket_id = 'photos');
create policy "photos delete" on storage.objects for delete to authenticated using (bucket_id = 'photos');
