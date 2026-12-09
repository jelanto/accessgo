import { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Volume2, X } from 'lucide-react';
import type { RouteGroup } from '../lib/routeGroups';
import {
  ASSISTANCE_OPTIONS, addDays, autoPickSeats, bookingSpeech, describeSeat, layoutFor, slotChoices, timetableChoices, todayIst,
  type Booking, type DepartureChoice,
} from '../lib/booking';
import { quickBook, SeatTakenError, takenSeats } from '../lib/bookingStore';
import { speakText, spell, cancelSpeech } from '../lib/voice';
import SeatMap from './SeatMap';
import TicketCard from './TicketCard';

type Props = {
  route: RouteGroup; origin: string; destination: string; preferences: Record<string, boolean>;
  userId: string | null; onClose: () => void; onBooked: (booking: Booking) => void; onViewBookings: () => void;
};

export default function BookingDialog({ route, origin, destination, preferences, userId, onClose, onBooked, onViewBookings }: Props) {
  const timetable = Boolean(route.legs?.length);
  const [day, setDay] = useState(todayIst);
  const choices: DepartureChoice[] = useMemo(() => timetable ? timetableChoices(route) : slotChoices(route, origin, destination, day), [route, timetable, origin, destination, day]);
  const [choiceId, setChoiceId] = useState('');
  const choice = choices.find(c => c.id === choiceId) ?? choices[0];
  const [passengers, setPassengers] = useState(1);
  const [name, setName] = useState('');
  const [taken, setTaken] = useState<Map<string, Set<string>> | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [assistance, setAssistance] = useState<string[]>(() => [
    ...(preferences.wheelchair || preferences.stepFree ? ['ramp', 'boarding'] : []),
    ...(preferences.voiceGuidance ? ['guide'] : []),
  ]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [booked, setBooked] = useState<Booking | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [liveText, setLiveText] = useState('');

  // If no slots remain today, start on tomorrow.
  useEffect(() => { if (!timetable && !choices.length && day === todayIst()) setDay(addDays(day, 1)); }, [timetable, choices.length, day]);

  // Load seat availability whenever the departure changes.
  const firstSegment = choice?.segments[0];
  useEffect(() => {
    if (!choice) { setTaken(null); return; }
    let active = true;
    setTaken(null); setSelected([]);
    takenSeats(choice.segments).then(map => { if (active) setTaken(map); }).catch(() => { if (active) setTaken(new Map()); });
    return () => { active = false; };
  }, [choice?.id]);

  useEffect(() => { setSelected(s => s.slice(0, passengers)); }, [passengers]);

  // Modal behaviour: focus inside, Escape closes, Tab stays inside, focus returns afterwards.
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>('h2')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); return; }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),a[href],[tabindex="0"]')].filter(el => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.(); };
  }, []);

  const layout = firstSegment ? layoutFor(firstSegment.mode) : null;
  const takenFirst = (firstSegment && taken?.get(firstSegment.serviceKey)) || new Set<string>();
  const freeCount = layout ? layout.seats.filter(s => !takenFirst.has(s.id)).length : 0;

  function toggleSeat(id: string) {
    setError('');
    const next = selected.includes(id) ? selected.filter(s => s !== id) : selected.length < passengers ? [...selected, id] : selected;
    const seat = layout?.seats.find(s => s.id === id);
    setSelected(next);
    setLiveText(`${seat ? describeSeat(seat) : id} ${next.includes(id) ? 'selected' : 'removed'}. ${next.length} of ${passengers} chosen.`);
  }
  function autoPick() {
    if (!layout || !taken) return;
    const picks = autoPickSeats(layout, takenFirst, passengers, preferences);
    if (!picks.length) { setError(`Only ${freeCount} seats are free on this departure. Choose fewer passengers or another time.`); return; }
    setSelected(picks); setError('');
    const labels = picks.map(id => { const s = layout.seats.find(x => x.id === id); return s ? describeSeat(s) : id; });
    setLiveText(`Selected ${labels.join('; ')}.`);
  }

  async function confirm() {
    if (!choice || saving) return;
    if (selected.length !== passengers) { setError(`Choose ${passengers} seat${passengers > 1 ? 's' : ''} — one for each passenger — or use “Choose best seats for me”.`); return; }
    setSaving(true); setError('');
    try {
      const booking = await quickBook({ userId, route, choice, passengers, prefs: preferences, origin, destination, assistance, passengerName: name, firstLegSeats: selected });
      setBooked(booking); onBooked(booking);
      if (preferences.voiceGuidance) { cancelSpeech(); void speakText(`${bookingSpeech(booking)} Your reference is ${spell(booking.reference)}.`); }
    } catch (e) {
      if (e instanceof SeatTakenError && choice) { setSelected([]); takenSeats(choice.segments).then(setTaken).catch(() => {}); }
      setError(e instanceof Error ? e.message : 'Could not complete the booking.');
    } finally { setSaving(false); }
  }

  const title = booked ? 'Booking confirmed' : 'Book seats';
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} className="auth-modal booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title">
        <button className="modal-close" type="button" onClick={onClose} aria-label="Close booking"><X size={19} /></button>
        <h2 id="booking-title" tabIndex={-1}>{title}</h2>
        <p className="booking-sub">{route.title} · {origin} → {destination}</p>

        {booked ? (
          <>
            <TicketCard booking={booked} />
            <div className="profile-actions">
              <button type="button" className="primary-button inline" onClick={onViewBookings}>View my bookings</button>
              <button type="button" className="secondary-button" onClick={() => { cancelSpeech(); void speakText(`${bookingSpeech(booked)} Your reference is ${spell(booked.reference)}.`); }}>Read aloud <Volume2 size={16} /></button>
              <button type="button" className="secondary-button" onClick={onClose}>Done</button>
            </div>
            {!userId && <p className="booking-hint">Saved on this device. Sign in before booking to keep tickets in your account across devices.</p>}
          </>
        ) : (
          <form onSubmit={e => { e.preventDefault(); void confirm(); }}>
            <fieldset className="booking-section">
              <legend>1. When are you travelling?</legend>
              {!timetable && (
                <div className="booking-row">
                  <label htmlFor="booking-day">Date</label>
                  <input id="booking-day" type="date" value={day} min={todayIst()} max={addDays(todayIst(), 30)} onChange={e => { if (e.target.value) { setDay(e.target.value); setChoiceId(''); } }} />
                </div>
              )}
              {choices.length ? (
                <div className="booking-row">
                  <label htmlFor="booking-departure">{timetable ? 'Departure (scheduled, IST)' : 'Departure time (IST)'}</label>
                  <select id="booking-departure" value={choice?.id ?? ''} onChange={e => setChoiceId(e.target.value)}>
                    {choices.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </div>
              ) : <p role="alert">{timetable ? 'All listed departures for this service have already left. Search again for later departures.' : 'No departures remain on this date. Choose another date.'}</p>}
              {!timetable && <small className="field-help">{route.metro_schedule ? 'Metro runs at published frequencies; you are booked on the first train at or after this time.' : 'Illustrative route: the time is your planned travel time.'}</small>}
            </fieldset>

            <fieldset className="booking-section">
              <legend>2. Passengers</legend>
              <div className="booking-row two">
                <div>
                  <label htmlFor="booking-count">Number of passengers</label>
                  <select id="booking-count" value={passengers} onChange={e => setPassengers(Number(e.target.value))}>
                    {[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="booking-name">Lead passenger name (optional)</label>
                  <input id="booking-name" value={name} maxLength={80} autoComplete="name" onChange={e => setName(e.target.value)} />
                </div>
              </div>
            </fieldset>

            <fieldset className="booking-section">
              <legend>3. Seats {firstSegment && choice && choice.segments.length > 1 ? `on ${firstSegment.title} (first leg)` : ''}</legend>
              {!choice ? null : !taken || !layout ? <p role="status">Checking seat availability…</p> : (
                <>
                  <div className="seat-toolbar">
                    <button type="button" className="secondary-button" onClick={autoPick}><Sparkles size={16} /> Choose best seats for me</button>
                    <span>{freeCount} of {layout.seats.length} free · {selected.length}/{passengers} chosen</span>
                  </div>
                  <SeatMap layout={layout} taken={takenFirst} selected={selected} max={passengers} onToggle={toggleSeat} />
                  {choice.segments.length > 1 && <small className="field-help">Seats on the connecting service{choice.segments.length > 2 ? 's' : ''} ({choice.segments.slice(1).map(s => s.title).join(', ')}) are chosen for you automatically, nearest the doors.</small>}
                </>
              )}
            </fieldset>

            <fieldset className="booking-section">
              <legend>4. Assistance (optional)</legend>
              <div className="profile-options">
                {ASSISTANCE_OPTIONS.map(a => (
                  <label className="profile-option" key={a.id}>
                    <input type="checkbox" checked={assistance.includes(a.id)} onChange={e => setAssistance(cur => e.target.checked ? [...cur, a.id] : cur.filter(x => x !== a.id))} />
                    <span className="profile-option-copy"><strong>{a.label}</strong><small>{a.detail}</small></span>
                  </label>
                ))}
              </div>
            </fieldset>

            <p className="booking-hint">No payment is taken. {route.is_demo ? 'This is an illustrative route, so the booking is for demonstration only.' : 'Occupancy by other passengers is simulated in this prototype.'}</p>
            {error && <p className="auth-error booking-error" role="alert">{error}</p>}
            <button className="primary-button" type="submit" disabled={saving || !choice || !taken}>{saving ? 'Booking…' : `Confirm ${passengers} seat${passengers > 1 ? 's' : ''}`}</button>
            <p className="sr-only" role="status" aria-live="polite">{liveText}</p>
          </form>
        )}
      </div>
    </div>
  );
}
