import { useState } from 'react';
import { api, type Departure } from '../lib/api';
import { candidatesForMode, findLocation } from '../lib/transitData';

type Row=Departure & {stop:string};
export default function NearbyBusDepartures({origin,requiresAccessibility=false}:{origin:string;requiresAccessibility?:boolean}) {
  const stops=candidatesForMode(findLocation(origin),'bus');
  const [rows,setRows]=useState<Row[]>([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  if(!stops.length) return null;
  async function load(){
    setBusy(true);setRows([]);setMessage('');
    try {
      const responses=await Promise.allSettled(stops.slice(0,4).map(async stop=>{
        const data=await api.departures(stop.id);
        return data.results.filter(r=>r.route_type==='3').map(r=>({...r,stop:stop.name}));
      }));
      const all=responses.flatMap(r=>r.status==='fulfilled'?r.value:[]).sort((a,b)=>Date.parse(a.scheduled_time)-Date.parse(b.scheduled_time));
      const unique=[...new Map(all.map(r=>[`${r.trip_id}|${r.stop}|${r.scheduled_time}`,r])).values()].slice(0,12);
      setRows(unique);
      if(!unique.length) setMessage(responses.some(r=>r.status==='rejected')?'Some timetable requests failed. Try again or check the MTC website.':'No upcoming bus departures were returned by the installed schedule.');
    }finally{setBusy(false);}
  }
  return <div style={{padding:'12px 0'}}>
    <h4 style={{margin:'0 0 8px'}}>Bus services near your starting point</h4>
    <p style={{margin:'0 0 8px'}}>No matching through bus itinerary was returned. These departures are nearby services only; they may not reach your destination. {requiresAccessibility&&'Selected accessibility facilities are not verified for these services.'}</p>
    <button className="secondary-button" type="button" disabled={busy} onClick={load}>{busy?'Loading…':requiresAccessibility?'Show unverified nearby departures':'Show scheduled bus departures'}</button>
    {rows.length>0&&<div style={{marginTop:10}}>{rows.map(r=><div key={`${r.trip_id}-${r.stop}-${r.scheduled_time}`} style={{padding:'8px 0',borderTop:'1px solid #e2e8e4'}}><strong>{r.route_name}</strong> · {new Date(r.scheduled_time).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})} IST<br/><small>Boarding stop: {r.stop}</small></div>)}<small>Timetable only, not live. Vehicle access details are not supplied.</small></div>}
    {message&&<p role="status">{message}</p>}
  </div>;
}
