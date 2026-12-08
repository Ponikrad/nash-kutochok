-- Запусти ПІСЛЯ того, як задеплоїв функцію notify і задав її секрети.
-- Перед запуском заміни два значення нижче:
--   <PROJECT_REF>  — ідентифікатор проєкту (видно в адресі: https://<PROJECT_REF>.supabase.co)
--   <PUSH_SECRET>  — той самий довгий рядок, що в секреті PUSH_SECRET функції

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- Адресу функції і секрет зберігаємо у Vault (зашифровано)
delete from vault.secrets where name in ('notify_url', 'push_secret');
select vault.create_secret('https://<PROJECT_REF>.supabase.co/functions/v1/notify', 'notify_url');
select vault.create_secret('<PUSH_SECRET>', 'push_secret');

-- Виклик функції з бази
create or replace function public.call_notify(payload jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  u text;
  s text;
begin
  select decrypted_secret into u from vault.decrypted_secrets where name = 'notify_url';
  select decrypted_secret into s from vault.decrypted_secrets where name = 'push_secret';
  if u is null then return; end if;
  perform net.http_post(
    url := u,
    body := payload,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s)
  );
end $$;
revoke all on function public.call_notify(jsonb) from public, anon, authenticated;

-- Хтось відповів на питання дня → сповістити другу половинку
create or replace function public.notify_on_answer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.call_notify(jsonb_build_object('type', 'answer', 'login', new.login, 'name', coalesce(new.author_name, new.login)));
  return new;
end $$;
drop trigger if exists answers_notify on public.answers;
create trigger answers_notify after insert on public.answers
  for each row execute function public.notify_on_answer();

-- Хтось додав хотілку → сповістити другу половинку
create or replace function public.notify_on_wish() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who text := coalesce((select split_part(email, '@', 1) from auth.users where id = new.created_by), '');
begin
  perform public.call_notify(jsonb_build_object('type', 'wish', 'login', who, 'name', coalesce(new.author_name, who), 'title', new.title));
  return new;
end $$;
drop trigger if exists wishes_notify on public.wishes;
create trigger wishes_notify after insert on public.wishes
  for each row execute function public.notify_on_wish();

-- Розклад (час в UTC): 7:00 UTC = 8:00 взимку / 9:00 влітку за Варшавою,
-- 19:00 UTC = 20:00 взимку / 21:00 влітку.
select cron.schedule('kutochok-morning', '0 7 * * *',  $$select public.call_notify('{"type":"morning"}'::jsonb)$$);
select cron.schedule('kutochok-evening', '0 19 * * *', $$select public.call_notify('{"type":"evening"}'::jsonb)$$);
