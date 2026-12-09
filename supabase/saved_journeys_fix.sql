-- Run once in Supabase SQL Editor. Safe to rerun. Existing legacy journeys are preserved.
begin;
create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  origin text not null, destination text not null,
  mode text not null default 'mixed',
  accessibility_needs text[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.trips add column if not exists route_title text;
alter table public.trips drop constraint if exists trips_mode_check;
alter table public.trips add constraint trips_mode_check check (mode in ('bus','metro','train','cab','walk','mixed')) not valid;
alter table public.trips enable row level security;
revoke all on public.trips from anon;
grant select, insert on public.trips to authenticated;
drop policy if exists trips_select_own on public.trips;
create policy trips_select_own on public.trips for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists trips_insert_own on public.trips;
create policy trips_insert_own on public.trips for insert to authenticated with check ((select auth.uid())=user_id);
create index if not exists trips_user_created_idx on public.trips(user_id,created_at desc);
-- Copy old records only if the legacy schema from the second project is present.
-- Preserve original IDs and user ownership. Do not infer accessibility needs from a legacy score.
do $$ begin
  if to_regclass('public.saved_journeys') is not null and
    (select count(*) from information_schema.columns where table_schema='public' and table_name='saved_journeys' and column_name in ('id','user_id','origin_name','destination_name','mode','route_title','created_at'))=7 then
    execute $sql$insert into public.trips(id,user_id,origin,destination,mode,route_title,created_at)
      select s.id,s.user_id,s.origin_name,s.destination_name,
      case when s.mode in ('bus','metro','train','cab','walk','mixed') then s.mode else 'mixed' end,
      s.route_title,s.created_at from public.saved_journeys s join auth.users u on u.id=s.user_id
      on conflict(id) do nothing$sql$;
  end if;
end $$;
commit;
notify pgrst, 'reload schema';
