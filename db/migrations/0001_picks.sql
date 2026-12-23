-- Picks: which side of a claim a person took, and when. Claims, events and grades stay in git; nothing
-- here holds or changes a result. Run once in the Supabase SQL editor (steps at the top of .github/workflows/picks.yml).
--
-- People may only read their own rows. Every change goes through a function below, which takes the person
-- from their sign-in and the time from this database's clock, never from the browser.
-- Everything outside `auth` is plain Postgres, so it can move to another host.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- Mixed into this person's fingerprints. Deleting the account deletes it, and then nobody can tie a
  -- published fingerprint to them.
  salt uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table public.picks (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  claim_id text not null check (length(claim_id) <= 100 and claim_id ~ '^clm_[a-z0-9]+(_[a-z0-9]+)*_v[0-9]+$'),
  side text not null check (side in ('yes', 'no')),
  picked_at timestamptz not null default now(),
  -- Set when the person switches sides or stops. The row stays, with the results it earned.
  ended_at timestamptz check (ended_at >= picked_at)
);
create unique index picks_one_open on public.picks (user_id, claim_id) where ended_at is null;
create index picks_by_user on public.picks (user_id, picked_at);

create table public.daily_digests (
  day date primary key,
  picks integer not null,
  fingerprint text not null,
  -- One hash per pick made or ended that day, so the day can still be checked after someone deletes theirs.
  leaves text[] not null
);

alter table public.profiles enable row level security;
alter table public.picks enable row level security;
alter table public.daily_digests enable row level security;

create policy "read your own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "read your own picks" on public.picks for select to authenticated using (user_id = (select auth.uid()));

-- Take a side, or switch. Tapping the side you already have changes nothing.
create function public.pick(claim text, chosen text) returns public.picks
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  mine public.picks;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  insert into public.profiles (id) values (me) on conflict do nothing;
  -- One change at a time per person, so two quick taps cannot open two picks.
  perform 1 from public.profiles where id = me for update;

  select * into mine from public.picks p where p.user_id = me and p.claim_id = claim and p.ended_at is null;
  if found and mine.side = chosen then
    return mine;
  end if;
  if (select count(*) from public.picks p where p.user_id = me and p.picked_at > now() - interval '1 day') >= 50 then
    raise exception 'That is a lot of picks for one day. Try again tomorrow' using errcode = '54000';
  end if;
  update public.picks p set ended_at = now() where p.id = mine.id;
  insert into public.picks (user_id, claim_id, side) values (me, claim, chosen) returning * into mine;
  return mine;
end $$;

-- Stop following a claim. The pick keeps the results it already has.
create function public.stop_pick(claim text) returns void
language sql security definer set search_path = '' as $$
  update public.picks set ended_at = now() where user_id = (select auth.uid()) and claim_id = claim and ended_at is null;
$$;

-- Delete the account and everything tied to it, at once.
create function public.delete_me() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

-- How many people are on each side, for anyone. Left out below five people, so a count cannot point at one.
create function public.side_counts() returns table (claim_id text, yes bigint, no bigint)
language sql stable security definer set search_path = '' as $$
  select p.claim_id, count(*) filter (where p.side = 'yes'), count(*) filter (where p.side = 'no')
  from public.picks p where p.ended_at is null
  group by p.claim_id having count(*) >= 5 order by p.claim_id;
$$;

-- Every pick made or ended, as one hash each. Times are in microseconds, so no setting can change the text.
create function public.pick_leaves() returns table (day date, made boolean, leaf text)
language sql stable security definer set search_path = '' as $$
  select (t.at at time zone 'UTC')::date, t.kind = 'made',
         encode(sha256(convert_to(concat_ws('|', t.kind, p.id, u.salt, p.claim_id, p.side, (extract(epoch from t.at) * 1000000)::bigint), 'UTF8')), 'hex')
  from public.picks p
  join public.profiles u on u.id = p.user_id
  cross join lateral (values ('made', p.picked_at), ('ended', p.ended_at)) t (kind, at)
  where t.at is not null;
$$;

-- For the daily job: fingerprint each finished day, once. `unmatched` counts rows whose hash is missing
-- from their day's list. It is 0 unless a row was changed or added after its day was closed.
create function public.close_days() returns table (day date, picks integer, fingerprint text, unmatched bigint)
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.daily_digests (day, picks, fingerprint, leaves)
  select l.day, count(*) filter (where l.made),
         encode(sha256(convert_to(string_agg(l.leaf, E'\n' order by l.leaf collate "C"), 'UTF8')), 'hex'),
         array_agg(l.leaf order by l.leaf collate "C")
  from public.pick_leaves() l
  -- Ten minutes' grace for a pick being saved as the day ends.
  where l.day < ((now() - interval '10 minutes') at time zone 'UTC')::date
  group by l.day
  on conflict do nothing;

  return query
  select d.day, d.picks, d.fingerprint,
         (select count(*) from public.pick_leaves() l where l.day = d.day and not (l.leaf = any (d.leaves)))
  from public.daily_digests d order by d.day;
end $$;

-- Supabase gives its public roles access to new tables and functions by default. Take it all away, then
-- hand back only what each one needs.
revoke all on public.profiles, public.picks, public.daily_digests from public, anon, authenticated, service_role;
revoke all on function public.pick(text, text), public.stop_pick(text), public.delete_me(), public.side_counts(),
  public.pick_leaves(), public.close_days() from public, anon, authenticated, service_role;

grant select on public.profiles, public.picks to authenticated;
grant execute on function public.pick(text, text), public.stop_pick(text), public.delete_me() to authenticated;
grant execute on function public.side_counts() to anon, authenticated;
-- The daily job and the private backup.
grant select on public.profiles, public.picks, public.daily_digests to service_role;
grant execute on function public.close_days() to service_role;
