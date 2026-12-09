// Where bookings live: the signed-in user's Supabase account (via database functions that
// lock seats atomically) or, for guests, this browser's local storage.
import { supabase } from './supabase';
import type { RouteOption } from './api';
import { autoPickSeats, fareNote, layoutFor, newReference, simulatedTaken, type Booking, type BookingSegment, type DepartureChoice, type SegmentPlan } from './booking';

const LOCAL_KEY = 'accessgo.bookings.v1';
const MIGRATION_HINT = 'Seat booking tables are not set up in Supabase yet. Run supabase/bookings.sql in the Supabase SQL Editor.';

export class SeatTakenError extends Error {}

function readLocal(): Booking[] {
  try { const data = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]'); return Array.isArray(data) ? data : []; } catch { return []; }
}
function writeLocal(rows: Booking[]) { localStorage.setItem(LOCAL_KEY, JSON.stringify(rows)); }

function explain(error: { message: string; code?: string }): Error {
  if (/SEAT_TAKEN/.test(error.message)) return new SeatTakenError('One or more of those seats were just booked by someone else. Please choose again.');
  if (error.code === 'PGRST202' || error.code === '42P01' || /does not exist|Could not find the function/i.test(error.message)) return new Error(MIGRATION_HINT);
  return new Error(error.message);
}

export async function listBookings(userId: string | null, signal?: AbortSignal): Promise<Booking[]> {
  if (!userId) return readLocal().sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!supabase) throw new Error('Supabase is not configured.');
  const query = supabase.from('bookings').select('*').eq('user_id', userId).order('created_at', { ascending: false });
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (error) throw explain(error);
  return (data ?? []) as Booking[];
}

/** Seats already taken on each service: simulated other passengers + real bookings. */
export async function takenSeats(segments: SegmentPlan[]): Promise<Map<string, Set<string>>> {
  const result = new Map<string, Set<string>>();
  for (const seg of segments) result.set(seg.serviceKey, simulatedTaken(seg.serviceKey, layoutFor(seg.mode)));
  for (const b of readLocal()) if (b.status === 'confirmed') for (const s of b.segments) for (const seat of s.seats) result.get(s.serviceKey)?.add(seat);
  if (supabase && segments.length) {
    const { data, error } = await supabase.rpc('taken_seats', { p_service_keys: segments.map(s => s.serviceKey) });
    if (!error) for (const row of (data ?? []) as { service_key: string; seat: string }[]) result.get(row.service_key)?.add(row.seat);
  }
  return result;
}

export async function createBooking(userId: string | null, booking: Booking): Promise<Booking> {
  // Final availability check right before saving.
  const taken = await takenSeats(booking.segments);
  if (booking.segments.some(s => s.seats.some(seat => taken.get(s.serviceKey)?.has(seat)))) throw new SeatTakenError('One or more of those seats are no longer available. Please choose again.');
  if (!userId) {
    const rows = readLocal();
    writeLocal([booking, ...rows]);
    return booking;
  }
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('book_seats', {
    p_reference: booking.reference, p_route_title: booking.route_title, p_mode: booking.mode,
    p_origin: booking.origin, p_destination: booking.destination, p_departure_at: booking.departure_at,
    p_passengers: booking.passengers, p_passenger_name: booking.passenger_name, p_assistance: booking.assistance,
    p_segments: booking.segments, p_fare_note: booking.fare_note, p_is_demo: booking.is_demo,
  });
  if (error) throw explain(error);
  return data as Booking;
}

export async function cancelBooking(userId: string | null, id: string): Promise<Booking> {
  if (!userId) {
    const rows = readLocal();
    const row = rows.find(b => b.id === id);
    if (!row) throw new Error('Booking not found on this device.');
    const updated: Booking = { ...row, status: 'cancelled', cancelled_at: new Date().toISOString() };
    writeLocal(rows.map(b => (b.id === id ? updated : b)));
    return updated;
  }
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('cancel_booking', { p_booking_id: id });
  if (error) throw explain(error);
  return data as Booking;
}

/** Build a booking with the best accessible seats on every leg (used by voice booking). */
export async function quickBook(args: {
  userId: string | null; route: RouteOption; choice: DepartureChoice; passengers: number;
  prefs: Record<string, boolean>; origin: string; destination: string; assistance: string[];
  passengerName?: string; firstLegSeats?: string[];
}): Promise<Booking> {
  const taken = await takenSeats(args.choice.segments);
  const segments: BookingSegment[] = args.choice.segments.map((seg, i) => {
    const seats = i === 0 && args.firstLegSeats?.length ? args.firstLegSeats : autoPickSeats(layoutFor(seg.mode), taken.get(seg.serviceKey) ?? new Set(), args.passengers, args.prefs);
    if (seats.length !== args.passengers) throw new SeatTakenError(`Not enough free seats on ${seg.title} for ${args.passengers} passenger${args.passengers > 1 ? 's' : ''}. Try another departure.`);
    return { ...seg, seats };
  });
  const booking: Booking = {
    id: crypto.randomUUID(), reference: newReference(), route_title: args.route.title, mode: args.route.mode,
    origin: args.origin, destination: args.destination, departure_at: args.choice.departureAt,
    passengers: args.passengers, passenger_name: (args.passengerName ?? '').trim().slice(0, 80), assistance: args.assistance,
    segments, fare_note: fareNote(args.route), is_demo: args.route.is_demo, status: 'confirmed', created_at: new Date().toISOString(),
  };
  return createBooking(args.userId, booking);
}
