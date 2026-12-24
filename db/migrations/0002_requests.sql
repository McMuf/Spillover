-- Ideas people want tested: hunches nobody is testing yet, and things we cannot test. Run once in the Supabase
-- SQL editor, after 0001. To read them, open the `request_counts` view there: the most asked for comes first.
--
-- Nobody needs an account, and a row does not say who asked. It holds choices from fixed lists. The only free
-- text is a rewritten "what would prove it wrong", which stays private to the maintainers.

create table public.requests (
  id bigint generated always as identity primary key,
  -- 'idea' can be tested and has no claim yet. 'cannot' is something we have no data for.
  kind text not null check (kind in ('idea', 'cannot')),
  -- Short codes joined by bars, such as fed|nasdaq|up|4|own.
  what text not null check (length(what) <= 80 and what ~ '^[a-z0-9_]+(\|[a-z0-9_]+){2,5}$'),
  -- How many versions were checked against history before this one was chosen.
  versions smallint not null check (versions between 1 and 999),
  falsifier text check (length(falsifier) <= 400),
  created_at timestamptz not null default now()
);
create index requests_by_time on public.requests (created_at);
alter table public.requests enable row level security;

create view public.request_counts with (security_invoker = true) as
  select what, kind, count(*) as asked, min(versions) as fewest_versions, max(created_at) as latest
  from public.requests group by what, kind order by count(*) desc, max(created_at) desc;

create function public.suggest(kind text, what text, versions integer, falsifier text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Anyone can call this, so a flood can only fill one day's small allowance.
  if (select count(*) from public.requests r where r.created_at > now() - interval '1 day') >= 300 then
    raise exception 'That is a lot of ideas for one day. Try again tomorrow' using errcode = '54000';
  end if;
  insert into public.requests (kind, what, versions, falsifier)
  values (suggest.kind, suggest.what, suggest.versions, nullif(trim(suggest.falsifier), ''));
end $$;

revoke all on public.requests, public.request_counts from public, anon, authenticated, service_role;
revoke all on function public.suggest(text, text, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.suggest(text, text, integer, text) to anon, authenticated;
grant select on public.requests, public.request_counts to service_role;
