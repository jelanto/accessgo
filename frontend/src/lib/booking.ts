// Seat booking model for the prototype: vehicle seat layouts, seat occupancy,
// accessible auto-selection and how a route becomes bookable journey segments.
// No payment is taken. Occupancy by other passengers is simulated per service.
import type { RouteOption } from './api';
import type { Leg } from './transitData';
import type { RouteGroup } from './routeGroups';
import { routeFare } from './routeFare';

export type VehicleMode = 'bus' | 'metro' | 'train';
export type SeatKind = 'standard' | 'priority' | 'wheelchair';
export type Seat = { id: string; label: string; x: number; y: number; kind: SeatKind; window: boolean; nearDoor: boolean };
export type LayoutMarker = { x: number; y: number; w?: number; text: string };
export type SeatLayout = { mode: VehicleMode; name: string; columns: number; rows: number; seats: Seat[]; markers: LayoutMarker[]; note: string };

// ---------------------------------------------------------------------------
// Layouts (illustrative, modelled on common Chennai vehicles)
// ---------------------------------------------------------------------------
function busLayout(): SeatLayout {
  // Low-floor city bus, 2 + 2 seating, front and middle doors on the left side.
  const seats: Seat[] = [], letters = ['A', 'B', 'C', 'D'], xs = [1, 2, 4, 5];
  for (let row = 1; row <= 10; row++) {
    letters.forEach((letter, i) => {
      if (row === 5 && i < 2) return; // middle door
      if (row === 6 && i < 2) { if (i === 0) seats.push({ id: 'W1', label: 'Wheelchair space', x: 1, y: 6, kind: 'wheelchair', window: false, nearDoor: true }); return; }
      seats.push({ id: `${row}${letter}`, label: `${row}${letter}`, x: xs[i], y: row, kind: row <= 2 ? 'priority' : 'standard', window: i === 0 || i === 3, nearDoor: row <= 2 || row === 4 || row === 6 });
    });
  }
  return { mode: 'bus', name: 'City bus (low floor)', columns: 5, rows: 10, seats,
    markers: [{ x: 1, y: 5, w: 2, text: 'Door' }],
    note: 'Front rows are priority seats for disabled and elderly passengers. Wheelchair space is beside the middle door, which has a ramp on low-floor buses.' };
}
function metroLayout(): SeatLayout {
  // One metro coach: longitudinal benches on both sides, door bays between seat groups.
  const seats: Seat[] = [];
  seats.push({ id: 'W1', label: 'Wheelchair space 1', x: 1, y: 1, kind: 'wheelchair', window: false, nearDoor: true });
  seats.push({ id: 'W2', label: 'Wheelchair space 2', x: 3, y: 1, kind: 'wheelchair', window: false, nearDoor: true });
  let n = 1;
  const groups = [[2, 7], [9, 14], [16, 21]];
  for (const [from, to] of groups) for (let y = from; y <= to; y++) for (const x of [1, 3]) {
    const nearDoor = y === from || y === to;
    seats.push({ id: `S${n}`, label: `${n}`, x, y, kind: y <= 3 ? 'priority' : 'standard', window: false, nearDoor });
    n++;
  }
  return { mode: 'metro', name: 'Metro coach 2', columns: 3, rows: 21, seats,
    markers: [{ x: 1, y: 8, w: 3, text: 'Doors' }, { x: 1, y: 15, w: 3, text: 'Doors' }],
    note: 'Seats 1 to 4 beside the wheelchair spaces are reserved for passengers with disabilities. Metro seats are normally unreserved; this prototype reserves them.' };
}
function trainLayout(): SeatLayout {
  // Chair-car coach, 3 + 2 seating, doors and accessible toilet at the coach ends.
  const seats: Seat[] = [], letters = ['A', 'B', 'C', 'D', 'E'], xs = [1, 2, 3, 5, 6];
  for (let row = 1; row <= 12; row++) letters.forEach((letter, i) => {
    if (row === 1 && i < 2) { if (i === 0) seats.push({ id: 'W1', label: 'Wheelchair space', x: 1, y: 1, kind: 'wheelchair', window: false, nearDoor: true }); return; }
    seats.push({ id: `${row}${letter}`, label: `${row}${letter}`, x: xs[i], y: row, kind: row <= 2 || row === 12 ? 'priority' : 'standard', window: i === 0 || i === 4, nearDoor: row <= 2 || row >= 11 });
  });
  return { mode: 'train', name: 'Chair car coach C1', columns: 6, rows: 12, seats, markers: [],
    note: 'Rows 1, 2 and 12 are nearest the doors and accessible toilet and are priority seats.' };
}
const layouts: Record<VehicleMode, () => SeatLayout> = { bus: busLayout, metro: metroLayout, train: trainLayout };
const layoutCache = new Map<VehicleMode, SeatLayout>();
export function layoutFor(mode: VehicleMode): SeatLayout {
  if (!layoutCache.has(mode)) layoutCache.set(mode, layouts[mode]());
  return layoutCache.get(mode)!;
}
export function describeSeat(seat: Seat) {
  if (seat.kind === 'wheelchair') return seat.label;
  const parts = [`Seat ${seat.label}`];
  if (seat.window) parts.push('window');
  if (seat.kind === 'priority') parts.push('priority seat');
  if (seat.nearDoor) parts.push('near door');
  return parts.join(', ');
}

// ---------------------------------------------------------------------------
// Simulated occupancy: deterministic per service so it stays the same on reload.
// ---------------------------------------------------------------------------
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function simulatedTaken(serviceKey: string, layout: SeatLayout): Set<string> {
  const random = rng(hash(serviceKey));
  const load = 0.3 + random() * 0.35; // 30–65% already booked by other passengers
  const taken = new Set<string>();
  for (const seat of layout.seats) {
    const chance = seat.kind === 'wheelchair' ? load * 0.25 : seat.kind === 'priority' ? load * 0.7 : load;
    if (random() < chance) taken.add(seat.id);
  }
  return taken;
}

// ---------------------------------------------------------------------------
// Accessible auto-selection: best seats first, companions kept together.
// ---------------------------------------------------------------------------
export function autoPickSeats(layout: SeatLayout, taken: Set<string>, count: number, prefs: Record<string, boolean>): string[] {
  const free = layout.seats.filter(s => !taken.has(s.id));
  const needsWheelchair = !!prefs.wheelchair;
  const needsAccess = needsWheelchair || !!prefs.stepFree || !!prefs.voiceGuidance;
  const seatScore = (s: Seat) => {
    let score = 0;
    if (s.kind === 'wheelchair') score += needsWheelchair ? -100 : 50; // keep wheelchair spaces free for those who need them
    if (needsAccess) { if (s.kind === 'priority') score -= 20; if (s.nearDoor) score -= 10; }
    else { if (s.kind === 'priority') score += 15; if (s.window) score -= 3; }
    return score + s.y * 0.1;
  };
  const picked: Seat[] = [];
  const pool = [...free];
  while (picked.length < count && pool.length) {
    let best = 0, bestScore = Infinity;
    pool.forEach((s, i) => {
      const together = picked.length ? Math.min(...picked.map(p => Math.abs(p.x - s.x) + Math.abs(p.y - s.y) * 1.5)) * 4 : 0;
      const companionPenalty = picked.length && s.kind === 'wheelchair' ? 60 : 0;
      const score = seatScore(s) * (picked.length ? 0.4 : 1) + together + companionPenalty;
      if (score < bestScore) { bestScore = score; best = i; }
    });
    picked.push(pool.splice(best, 1)[0]);
  }
  return picked.length === count ? picked.map(s => s.id) : [];
}

// ---------------------------------------------------------------------------
// Turning a route into bookable segments
// ---------------------------------------------------------------------------
export type DepartureChoice = { id: string; label: string; departureAt: string; arrivalAt?: string; segments: SegmentPlan[] };
export type SegmentPlan = { serviceKey: string; mode: VehicleMode; title: string; from: string; to: string; departureAt: string; arrivalAt?: string };

const legMode = (leg: Leg): VehicleMode | null => leg.route_type === '1' ? 'metro' : leg.route_type === '2' ? 'train' : leg.route_type === '3' ? 'bus' : null;
function routeMode(route: RouteOption): VehicleMode | null {
  const m = route.mode.toLowerCase();
  if (m.includes('taxi') || m.includes('road') || m.includes('walk') || m.includes('cycl') || m.includes('driv')) return null;
  if (m.includes('metro')) return 'metro';
  if (m.includes('bus')) return 'bus';
  if (m.includes('train') || m.includes('rail')) return 'train';
  return null;
}
/** Whether seats can be booked on this route (public transport only). */
export function isBookable(route: RouteOption) {
  if (route.legs?.length) return route.legs.every(l => legMode(l) != null);
  return routeMode(route) != null;
}

const istTime = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
const istDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' });
export const formatDeparture = (iso: string) => `${istDate(iso)}, ${istTime(iso)}`;
const istDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Timetable departures that have not left yet, each split into bookable legs. */
export function timetableChoices(route: RouteGroup): DepartureChoice[] {
  const now = Date.now();
  return route.departures.filter(d => d.legs?.length && Date.parse(d.legs[0].scheduled_departure) > now - 60_000).map(d => {
    const legs = d.legs!;
    return {
      id: legs.map(l => l.trip_id).join('|') + legs[0].scheduled_departure,
      label: `${formatDeparture(legs[0].scheduled_departure)} → ${istTime(legs[legs.length - 1].scheduled_arrival)}${legs.length > 1 ? ` · ${legs.length - 1} change${legs.length > 2 ? 's' : ''}` : ''}`,
      departureAt: legs[0].scheduled_departure, arrivalAt: legs[legs.length - 1].scheduled_arrival,
      segments: legs.map(l => ({
        serviceKey: `gtfs|${l.trip_id}|${istDay(l.scheduled_departure)}`,
        mode: legMode(l)!, title: l.route_name || (legMode(l) ?? 'Service'),
        from: l.origin_stop_name, to: l.destination_stop_name, departureAt: l.scheduled_departure, arrivalAt: l.scheduled_arrival,
      })),
    };
  });
}

/** 15-minute departure slots (05:00–22:45 IST) for frequency-based and sample routes. */
export function slotChoices(route: RouteOption, from: string, to: string, day: string): DepartureChoice[] {
  const mode = routeMode(route);
  if (!mode) return [];
  const choices: DepartureChoice[] = [];
  const now = Date.now();
  for (let minutes = 5 * 60; minutes <= 22 * 60 + 45; minutes += 15) {
    const hh = String(Math.floor(minutes / 60)).padStart(2, '0'), mm = String(minutes % 60).padStart(2, '0');
    const iso = new Date(`${day}T${hh}:${mm}:00+05:30`).toISOString();
    if (Date.parse(iso) < now + 5 * 60_000) continue;
    const direction = route.metro_schedule?.towards ?? '';
    choices.push({
      id: iso, label: `${hh}:${mm}`, departureAt: iso,
      segments: [{ serviceKey: `slot|${mode}|${route.title}|${direction}|${iso}`, mode, title: route.title, from: route.metro_schedule?.from ?? from, to: route.metro_schedule?.to ?? to, departureAt: iso }],
    });
  }
  return choices;
}
export const todayIst = () => istDay(new Date().toISOString());
export function addDays(day: string, days: number) {
  const d = new Date(`${day}T12:00:00+05:30`); d.setUTCDate(d.getUTCDate() + days); return istDay(d.toISOString());
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------
export type BookingSegment = SegmentPlan & { seats: string[] };
export type Booking = {
  id: string; reference: string; route_title: string; mode: string;
  origin: string; destination: string; departure_at: string;
  passengers: number; passenger_name: string; assistance: string[];
  segments: BookingSegment[]; fare_note: string; is_demo: boolean;
  status: 'confirmed' | 'cancelled'; created_at: string; cancelled_at?: string | null;
};
export const ASSISTANCE_OPTIONS = [
  { id: 'boarding', label: 'Boarding assistance from staff', detail: 'Staff meet you at the boarding point and help you on board.' },
  { id: 'ramp', label: 'Ramp or lift deployment', detail: 'Ask for the vehicle ramp or station lift to be ready.' },
  { id: 'guide', label: 'Guidance for a visually impaired passenger', detail: 'Staff guide you to your seat and tell you when your stop is near.' },
  { id: 'alight', label: 'Help when getting off', detail: 'Staff help at the destination stop.' },
] as const;

const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newReference() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return 'AG' + Array.from(bytes, b => REF_CHARS[b % REF_CHARS.length]).join('');
}
export function fareNote(route: RouteOption) {
  const fare = routeFare(route);
  return fare.startsWith('₹') ? `${fare}. Pay at the station or on board; no payment is taken in this prototype.` : 'Fare not supplied. No payment is taken in this prototype.';
}
export function seatLabels(segment: BookingSegment) {
  const layout = layoutFor(segment.mode);
  return segment.seats.map(id => { const seat = layout.seats.find(s => s.id === id); return seat?.kind === 'wheelchair' ? seat.label : `Seat ${seat?.label ?? id}`; });
}
export function bookingSpeech(b: Booking) {
  const segs = b.segments.map(s => `${s.title}, from ${s.from} at ${formatDeparture(s.departureAt)}, to ${s.to}: ${seatLabels(s).join(', ')}`).join('. Then ');
  return `Booking ${b.status === 'cancelled' ? 'cancelled' : 'confirmed'}. ${b.passengers} passenger${b.passengers > 1 ? 's' : ''}. ${segs}. ${b.assistance.length ? 'Assistance requested.' : ''}`;
}
