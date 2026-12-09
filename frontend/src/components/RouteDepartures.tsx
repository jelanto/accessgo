import { useState } from 'react';
import { api, type Departure } from '../lib/api';
import type { Leg } from '../lib/transitData';

export default function RouteDepartures({ legs }: { legs: Leg[] }) {
  const [departures,setDepartures]=useState<Departure[]>([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const stop=legs[0];
  async function load(){
    setBusy(true);setMessage('');setDepartures([]);
    try {
      const data=await api.departures(stop.origin_stop_id);
      setDepartures(data.results);
      setMessage(data.results.length ? 'Published times only. Not live vehicle tracking.' : 'No upcoming departures in the installed feed.');
    }catch(e){setMessage(e instanceof Error?e.message:'Could not load departures.');}
    finally{setBusy(false);}
  }
  return <div style={{margin:'12px 0'}}>
    <button type="button" className="secondary-button" onClick={load} disabled={busy}>{busy?'Loading…':`Show upcoming departures · ${stop.origin_stop_name}`}</button>
    {departures.length>0 && <ul>{departures.map((d,i)=><li key={`${d.trip_id}-${i}`}>{d.route_name} · {new Date(d.scheduled_time).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})} IST</li>)}</ul>}
    {message&&<p role="status">{message}</p>}
  </div>;
}
