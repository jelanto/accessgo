-- AccessGo seat booking (prototype, no payments).
-- Run once in the Supabase SQL Editor, after the existing migrations. Safe to rerun.
-- Nothing in the existing trips/profiles tables is changed.
--
-- Design:
--   * bookings       : one row per booking, readable only by its owner (RLS).
--   * booking_seats  : one row per seat per service. The primary key (service_key, seat)
--                      makes double booking impossible, even when two people click at once.
--   * Browsers never write these tables directly. They call book_seats / cancel_booking,
--     which validate input and run in a single transaction.
--   * taken_seats returns only seat labels for given services (no personal data), so
--     guests and signed-in users both see seats that other users have booked.
begin;

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reference text not null unique,
  route_title text not null,
  mode text not null,
  origin text not null,
  destination text not null,
  departure_at timestamptz not null,
  passengers int not null check (passengers between 1 and 6),
  passenger_name text not null default '',
  assistance text[] not null default '{}',
  segments jsonb not null,
  fare_note text not null default '',
  is_demo boolean not null default false,
  status text not null default 'confirmed' check (status in ('confirmed','cancelled')),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz
);
create index if not exists bookings_user_created_idx on public.bookings(user_id, created_at desc);

create table if not exists public.booking_seats (
  booking_id uuid not null references public.bookings(id) on delete cascade,
  service_key text not null,
  seat text not null,
  primary key (service_key, seat)
);
create index if not exists booking_seats_booking_idx on public.booking_seats(booking_id);

alter table public.bookings enable row level security;
alter table public.booking_seats enable row level security;
revoke all on public.bookings from anon, authenticated;
revoke all on public.booking_seats from anon, authenticated;
grant select on public.bookings to authenticated;
drop policy if exists bookings_select_own on public.bookings;
create policy bookings_select_own on public.bookings for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.book_seats(
  p_reference text, p_route_title text, p_mode text, p_origin text, p_destination text,
  p_departure_at timestamptz, p_passengers int, p_passenger_name text, p_assistance text[],
  p_segments jsonb, p_fare_note text, p_is_demo boolean
) returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  result public.bookings;
  seg jsonb;
  seat_id text;
begin
  if uid is null then raise exception 'Sign in to book seats.'; end if;
  if p_passengers is null or p_passengers < 1 or p_passengers > 6 then raise exception 'Choose between 1 and 6 passengers.'; end if;
  if p_departure_at < now() - interval '5 minutes' then raise exception 'This departure has already left.'; end if;
  if jsonb_typeof(p_segments) <> 'array' or jsonb_array_length(p_segments) not between 1 and 4 then raise exception 'Invalid journey segments.'; end if;
  if char_length(p_reference) > 16 or char_length(p_route_title) > 300 or char_length(coalesce(p_passenger_name,'')) > 80 then raise exception 'Booking details are too long.'; end if;
  for seg in select * from jsonb_array_elements(p_segments) loop
    if jsonb_typeof(seg->'seats') <> 'array' or jsonb_array_length(seg->'seats') <> p_passengers then raise exception 'Choose one seat for each passenger.'; end if;
    if char_length(coalesce(seg->>'serviceKey','')) not between 1 and 300 then raise exception 'Invalid service.'; end if;
  end loop;

  insert into public.bookings(user_id, reference, route_title, mode, origin, destination, departure_at,
    passengers, passenger_name, assistance, segments, fare_note, is_demo)
  values (uid, p_reference, p_route_title, p_mode, p_origin, p_destination, p_departure_at,
    p_passengers, coalesce(p_passenger_name,''), coalesce(p_assistance,'{}'), p_segments, coalesce(p_fare_note,''), coalesce(p_is_demo,false))
  returning * into result;

  for seg in select * from jsonb_array_elements(p_segments) loop
    for seat_id in select jsonb_array_elements_text(seg->'seats') loop
      if char_length(seat_id) > 10 then raise exception 'Invalid seat.'; end if;
      insert into public.booking_seats(booking_id, service_key, seat) values (result.id, seg->>'serviceKey', seat_id);
    end loop;
  end loop;
  return result;
exception when unique_violation then
  raise exception 'SEAT_TAKEN: One or more selected seats were just booked by someone else.';
end $$;

create or replace function public.cancel_booking(p_booking_id uuid) returns public.bookings
language plpgsql security definer set search_path = public as $$
declare result public.bookings;
begin
  update public.bookings set status = 'cancelled', cancelled_at = now()
    where id = p_booking_id and user_id = auth.uid() and status = 'confirmed'
    returning * into result;
  if result.id is null then raise exception 'Booking not found or already cancelled.'; end if;
  delete from public.booking_seats where booking_id = p_booking_id;
  return result;
end $$;

create or replace function public.taken_seats(p_service_keys text[])
returns table(service_key text, seat text)
language sql stable security definer set search_path = public as $$
  select s.service_key, s.seat from public.booking_seats s
  where s.service_key = any(p_service_keys[1:20]);
$$;

revoke all on function public.book_seats(text,text,text,text,text,timestamptz,int,text,text[],jsonb,text,boolean) from public, anon;
revoke all on function public.cancel_booking(uuid) from public, anon;
revoke all on function public.taken_seats(text[]) from public;
grant execute on function public.book_seats(text,text,text,text,text,timestamptz,int,text,text[],jsonb,text,boolean) to authenticated;
grant execute on function public.cancel_booking(uuid) to authenticated;
grant execute on function public.taken_seats(text[]) to anon, authenticated;

commit;
notify pgrst, 'reload schema';
