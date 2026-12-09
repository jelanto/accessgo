import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Accessibility } from 'lucide-react';
import { describeSeat, type SeatLayout } from '../lib/booking';

// Seat picker. One Tab stop for the whole map; arrow keys move between seats
// (roving tab index), Enter or Space selects. Every seat has a full spoken label.
export default function SeatMap({ layout, taken, selected, max, onToggle }: {
  layout: SeatLayout; taken: Set<string>; selected: string[]; max: number; onToggle: (seatId: string) => void;
}) {
  const ordered = [...layout.seats].sort((a, b) => a.y - b.y || a.x - b.x);
  const [focusId, setFocusId] = useState<string>(() => selected[0] ?? ordered.find(s => !taken.has(s.id))?.id ?? ordered[0]?.id);
  const refs = useRef(new Map<string, HTMLButtonElement>());
  // After "choose best seats", the map's Tab stop moves to the first chosen seat.
  useEffect(() => { if (selected[0] && !selected.includes(focusId)) setFocusId(selected[0]); }, [selected.join('|')]);

  function move(e: KeyboardEvent, fromId: string) {
    const from = layout.seats.find(s => s.id === fromId);
    if (!from) return;
    const dirs: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    let target = undefined as (typeof ordered)[number] | undefined;
    if (dirs[e.key]) {
      const [dx, dy] = dirs[e.key];
      // Nearest seat in that direction, preferring the same row/column.
      target = layout.seats.filter(s => (dx ? Math.sign(s.x - from.x) === dx : Math.sign(s.y - from.y) === dy))
        .sort((a, b) => (dx ? Math.abs(a.y - from.y) * 10 + Math.abs(a.x - from.x) - (Math.abs(b.y - from.y) * 10 + Math.abs(b.x - from.x))
          : Math.abs(a.x - from.x) * 10 + Math.abs(a.y - from.y) - (Math.abs(b.x - from.x) * 10 + Math.abs(b.y - from.y))))[0];
    } else if (e.key === 'Home') target = ordered[0];
    else if (e.key === 'End') target = ordered[ordered.length - 1];
    if (!target) return;
    e.preventDefault();
    setFocusId(target.id);
    refs.current.get(target.id)?.focus();
  }

  const full = selected.length >= max;
  return (
    <div className="seat-map-wrap">
      <div className="seat-legend" aria-hidden="true">
        <span><i className="seat-swatch" /> Available</span>
        <span><i className="seat-swatch priority" /> Priority</span>
        <span><i className="seat-swatch wheelchair" /> Wheelchair space</span>
        <span><i className="seat-swatch selected" /> Your seat</span>
        <span><i className="seat-swatch taken" /> Booked</span>
      </div>
      <div className={`seat-vehicle seat-vehicle-${layout.mode}`}>
        <div className="seat-vehicle-front" aria-hidden="true">{layout.mode === 'bus' ? 'Front · driver' : layout.mode === 'metro' ? 'Coach end' : 'Coach front · doors'}</div>
        <div
          className="seat-grid"
          role="group"
          aria-label={`${layout.name} seat map. Use arrow keys to move between seats and Enter to select. ${selected.length} of ${max} seats selected.`}
          style={{ gridTemplateColumns: `repeat(${layout.columns}, minmax(34px, 46px))`, gridTemplateRows: `repeat(${layout.rows}, 40px)` }}
        >
          {layout.markers.map((m, i) => <div key={i} className="seat-marker" aria-hidden="true" style={{ gridColumn: `${m.x} / span ${m.w ?? 1}`, gridRow: m.y }}>{m.text}</div>)}
          {ordered.map(seat => {
            const isTaken = taken.has(seat.id), isSelected = selected.includes(seat.id);
            const disabled = isTaken || (!isSelected && full);
            const state = isTaken ? 'booked, unavailable' : isSelected ? 'selected' : full ? 'available, but you have selected enough seats' : 'available';
            return (
              <button
                key={seat.id}
                ref={el => { if (el) refs.current.set(seat.id, el); else refs.current.delete(seat.id); }}
                type="button"
                className={`seat seat-${seat.kind}${isTaken ? ' is-taken' : ''}${isSelected ? ' is-selected' : ''}`}
                style={{ gridColumn: seat.kind === 'wheelchair' && layout.mode !== 'metro' ? `${seat.x} / span 2` : seat.x, gridRow: seat.y }}
                aria-pressed={isSelected}
                aria-disabled={disabled}
                aria-label={`${describeSeat(seat)}, ${state}`}
                title={`${describeSeat(seat)} — ${state}`}
                tabIndex={seat.id === focusId ? 0 : -1}
                onFocus={() => setFocusId(seat.id)}
                onKeyDown={e => move(e, seat.id)}
                onClick={() => { if (!disabled) onToggle(seat.id); }}
              >
                {seat.kind === 'wheelchair' ? <Accessibility size={16} aria-hidden="true" /> : seat.label}
              </button>
            );
          })}
        </div>
      </div>
      <p className="seat-note">{layout.note}</p>
    </div>
  );
}
