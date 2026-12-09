import { Check } from 'lucide-react';
import type { RouteOption } from '../lib/api';
import { selectedFacilities } from '../lib/routeAccess';
import { routeFare } from '../lib/routeFare';
export default function RouteFacilities({route,preferences}:{route:RouteOption;preferences:Record<string,boolean>}) {
  const metro=route.metro_schedule, facilities=selectedFacilities(route,preferences);
  return <div style={{margin:'16px 0',display:'grid',gap:10}}>
    <p style={{margin:0}}><strong>Fare:</strong> {routeFare(route)}</p>
    {metro&&<>
      <h4 style={{margin:0}}>Metro service & timings</h4>
      <div><strong>Service:</strong> {route.title}<br/><strong>Board:</strong> {metro.from} Metro<br/><strong>Alight:</strong> {metro.to} Metro<br/><strong>Direction:</strong> {metro.towards}<br/><strong>Service hours:</strong> {metro.hours}</div>
      <div style={{border:'1px solid #dce9de',borderRadius:10,padding:12}}><strong>Train frequency (IST)</strong><p style={{margin:'6px 0'}}>Monday–Saturday: {metro.weekday}</p><p style={{margin:'6px 0'}}>Sunday / holidays: {metro.holiday}</p><small>Peak: Mon–Sat 08:00–11:00 and 17:00–20:00; Sundays/holidays 12:00–20:00. Published 24 Nov 2026. Station-specific departure times and individual train numbers are not supplied.</small></div>
    </>}
    {facilities.length>0&&<><h4 style={{margin:0}}>Your selected accessibility facilities</h4>{facilities.map(f=><span key={f.id} style={{display:'flex',alignItems:'center',gap:8}}><Check size={16} aria-hidden="true"/> {f.detail}</span>)}<small>CMRL-published design facilities. Current lift operation and accessible street connections are not monitored.</small></>}
  </div>;
}
