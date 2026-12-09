import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { BusFront, TrainFront, Ticket } from 'lucide-react';
import { ASSISTANCE_OPTIONS, formatDeparture, seatLabels, type Booking } from '../lib/booking';

// E-ticket: booking reference, journey, seats and a QR code for staff to scan.
export default function TicketCard({ booking }: { booking: Booking }) {
  const [qr, setQr] = useState('');
  useEffect(() => {
    let active = true;
    const payload = ['ACCESSGO', booking.reference, booking.departure_at, ...booking.segments.map(s => `${s.serviceKey}#${s.seats.join('+')}`)].join('|');
    QRCode.toDataURL(payload, { margin: 1, width: 168, errorCorrectionLevel: 'M' }).then(url => { if (active) setQr(url); }).catch(() => {});
    return () => { active = false; };
  }, [booking]);
  const cancelled = booking.status === 'cancelled';
  const Icon = booking.mode.toLowerCase().includes('bus') ? BusFront : booking.mode.toLowerCase().includes('metro') || booking.mode.toLowerCase().includes('train') ? TrainFront : Ticket;
  return (
    <section className={`ticket-card${cancelled ? ' is-cancelled' : ''}`} aria-label={`Ticket ${booking.reference}${cancelled ? ', cancelled' : ''}`}>
      <div className="ticket-main">
        <div className="ticket-head">
          <span className="route-icon"><Icon size={20} aria-hidden="true" /></span>
          <div>
            <span className="eyebrow muted">{cancelled ? 'CANCELLED' : 'BOOKING CONFIRMED'}{booking.is_demo ? ' · ILLUSTRATIVE ROUTE' : ''}</span>
            <h3>{booking.route_title}</h3>
          </div>
        </div>
        <p className="ticket-ref">Reference <strong>{booking.reference}</strong></p>
        <dl className="ticket-facts">
          <div><dt>From</dt><dd>{booking.origin}</dd></div>
          <div><dt>To</dt><dd>{booking.destination}</dd></div>
          <div><dt>Departs</dt><dd>{formatDeparture(booking.departure_at)} IST</dd></div>
          <div><dt>Passengers</dt><dd>{booking.passengers}{booking.passenger_name ? ` · ${booking.passenger_name}` : ''}</dd></div>
        </dl>
        {booking.segments.map((s, i) => (
          <p key={i} className="ticket-seg">
            <strong>{booking.segments.length > 1 ? `Leg ${i + 1}: ` : ''}{s.title}</strong> · {s.from} → {s.to}, {formatDeparture(s.departureAt)}<br />
            <span>{seatLabels(s).join(', ')}</span>
          </p>
        ))}
        {booking.assistance.length > 0 && <p className="ticket-assist"><strong>Assistance requested:</strong> {ASSISTANCE_OPTIONS.filter(a => booking.assistance.includes(a.id)).map(a => a.label).join('; ')}</p>}
        <small className="ticket-note">{booking.fare_note} Prototype booking: show this to staff; operators are not notified automatically.</small>
      </div>
      <div className="ticket-qr">
        {qr ? <img src={qr} width={140} height={140} alt={`QR code for booking ${booking.reference}`} /> : <div className="ticket-qr-placeholder" aria-hidden="true" />}
        <small aria-hidden="true">{booking.reference}</small>
      </div>
    </section>
  );
}
