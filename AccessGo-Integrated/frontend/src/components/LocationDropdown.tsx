import { useState } from 'react';
import type { CSSProperties } from 'react';
import { findLocation, locationOptions } from '../lib/transitData';

// Keep the existing route planner's exact location labels as option values.
const ordered = locationOptions.filter(s=>s.source==='seed'||s.served).sort((a, b) =>
  a.city.localeCompare(b.city) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
);
const groups = [
  { title: 'Tamil Nadu transport hubs (demo)', stops: ordered.filter(s => s.source === 'seed') },
  { title: 'Chennai scheduled transport stops (GTFS)', stops: ordered.filter(s => s.source === 'gtfs') },
];
const listOptions = groups.map(group => (
  <optgroup key={group.title} label={`${group.title} — ${group.stops.length}`}>
    {group.stops.map(stop => (
      <option key={`${stop.source}-${stop.id}`} value={stop.label}>{stop.label}</option>
    ))}
  </optgroup>
));
const CUSTOM = '__accessgo_custom_location__';
const selectStyle: CSSProperties = {
  flex: '1 1 0%', width: '0', minWidth: 0, height: '100%',
  border: 0, background: 'transparent', color: 'inherit',
  fontFamily: 'inherit', fontSize: 'inherit', cursor: 'pointer',
};

export default function LocationDropdown({ id, value, onChange, placeholder, disabled }: {
  id: string; value: string; onChange: (value: string) => void; placeholder: string; disabled?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const known = Boolean(findLocation(value));

  // Retain manual / voice-entered places for the existing road-route logic.
  if (editing && !known) {
    return <>
      <input id={id} value={value} onChange={e => onChange(e.target.value)}
        placeholder="Enter a custom place" required disabled={disabled} autoFocus />
      <button type="button" className="swap-button" style={{ flexShrink: 0 }}
        aria-label="Return to location dropdown" title="Return to location dropdown"
        disabled={disabled} onClick={() => setEditing(false)}>▾</button>
    </>;
  }

  return <select id={id} value={value} style={selectStyle} required disabled={disabled}
    aria-label={id === 'origin' ? 'Select starting point' : 'Select destination'}
    onChange={e => {
      if (e.target.value === CUSTOM) {
        onChange('');
        setEditing(true);
      } else {
        setEditing(false);
        onChange(e.target.value);
      }
    }}>
    <option value="" disabled>{placeholder}</option>
    {value && !known && <option value={value}>{value} (custom place)</option>}
    <option value={CUSTOM}>Enter a custom location...</option>
    {listOptions}
  </select>;
}
