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

-- ===== Питання дня =====
create table if not exists public.answers (
  id          uuid primary key default gen_random_uuid(),
  day         date not null,
  question    text not null,
  answer      text not null,
  login       text not null,
  author_name text,
  author      uuid not null default auth.uid() references auth.users on delete cascade,
  created_at  timestamptz not null default now(),
  unique (day, author)
);

-- ===== Push-сповіщення (підписки пристроїв) =====
create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  login       text not null,
  prefs       jsonb not null default '{"reminders": true, "partner": true, "question": true}',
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

-- Питання дня: чужу відповідь видно тільки після того, як відповів сам.
-- Це перевіряє сама база, тому підглянути не вийде навіть через код сторінки.
alter table public.answers enable row level security;

create or replace function public.i_answered(d date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.answers where day = d and author = auth.uid());
$$;

-- Хто вже відповів сьогодні (тільки логіни, без тексту відповіді)
create or replace function public.who_answered(d date) returns table (login text)
language sql stable security definer set search_path = public as $$
  select distinct a.login from public.answers a where a.day = d;
$$;

revoke all on function public.i_answered(date), public.who_answered(date) from public, anon;
grant execute on function public.i_answered(date), public.who_answered(date) to authenticated;

drop policy if exists "answers read"   on public.answers;
drop policy if exists "answers insert" on public.answers;
drop policy if exists "answers update" on public.answers;
drop policy if exists "answers delete" on public.answers;
create policy "answers read"   on public.answers for select to authenticated using (author = auth.uid() or public.i_answered(day));
create policy "answers insert" on public.answers for insert to authenticated with check (author = auth.uid());
create policy "answers update" on public.answers for update to authenticated using (author = auth.uid());
create policy "answers delete" on public.answers for delete to authenticated using (author = auth.uid());

-- ===== Доступ до таблиць через API =====
-- Явно відкриваємо таблиці для залогінених (на випадок, якщо в проєкті вимкнено
-- «Grant API access to new tables automatically»). Анонімам — нічого.
-- Що саме видно, все одно вирішують політики RLS вище.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.wishes, public.photos, public.media, public.important_dates,
  public.answers, public.push_subscriptions
to authenticated;
revoke all on
  public.wishes, public.photos, public.media, public.important_dates,
  public.answers, public.push_subscriptions
from anon;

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
