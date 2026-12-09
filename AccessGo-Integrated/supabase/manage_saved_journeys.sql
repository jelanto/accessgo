-- Apply after saved_journeys_fix.sql. No existing records are deleted by this script.
begin;
alter table public.trips enable row level security;
revoke delete, update on public.trips from anon;
grant delete on public.trips to authenticated;
grant update (accessibility_needs) on public.trips to authenticated;
drop policy if exists trips_delete_own on public.trips;
create policy trips_delete_own on public.trips for delete to authenticated using ((select auth.uid())=user_id);
drop policy if exists trips_update_own on public.trips;
create policy trips_update_own on public.trips for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
commit;
notify pgrst, 'reload schema';
