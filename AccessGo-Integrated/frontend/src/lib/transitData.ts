import { TAMIL_NADU_TRANSIT_STOPS } from '../data/tamilNaduTransit';
import chennaiStops from '../data/chennaiStops.json';
import { planAccessibleRoutes, haversineKm } from '../utils/routing';
import type { RouteOption } from './api';
import { metroStation } from './officialMetro';

export type MapPoint = { name: string; lat: number; lng: number };
export type LocationOption = { id: string; name: string; city: string; label: string; source: 'seed' | 'gtfs'; lat: number | null; lng: number | null; served: boolean };
export type MapSegment = { points: [number, number][]; kind: 'published shape' | 'road network' | 'stop connection' };
export const locationOptions: LocationOption[] = [
  ...TAMIL_NADU_TRANSIT_STOPS.map(s => ({id: s.id, name: s.name, city: s.city, label: `${s.name}, ${s.city} (TN demo)`, source: 'seed' as const, lat:s.lat, lng:s.lng, served:false})),
  ...chennaiStops.map(s => ({id: s.id, name: s.name, city: 'Chennai', label: `${s.name} — Chennai GTFS [${s.id}]`, source: 'gtfs' as const, lat:s.lat, lng:s.lng, served:s.served})),
];
const byLabel = new Map(locationOptions.map(s => [s.label, s]));
export const findLocation = (value: string) => byLabel.get(value.trim());
export const placeName = (value: string) => {
  const stop = findLocation(value);
  return stop ? `${stop.name}, ${stop.city}` : value.trim();
};
export const initialOrigin = '';
export const initialDestination = '';
const byGtfsId = new Map(locationOptions.filter(s => s.source === 'gtfs').map(s => [s.id,s]));
export function pointFor(stop: LocationOption | undefined): MapPoint | null {
  return stop && stop.lat != null && stop.lng != null && Number.isFinite(stop.lat) && Number.isFinite(stop.lng) ? {name:stop.name,lat:stop.lat,lng:stop.lng} : null;
}
const normalize = (s:string) => s.toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\b(metro|railway|station|bus|terminus|interchange|hub|road|mrt[s]?)\b/g,' ').replace(/\s+/g,' ').trim();
// Match Chennai demo hubs only to nearby, similarly named, served stops. Never silently substitute a distant stop.
export function scheduledCandidates(stop: LocationOption | undefined): LocationOption[] {
  if (!stop) return [];
  if (stop.source === 'gtfs') return [stop];
  const p = pointFor(stop), seed = TAMIL_NADU_TRANSIT_STOPS.find(s=>s.id===stop.id);
  if (stop.city !== 'Chennai' || !p || !seed) return [];
  const name = normalize(stop.name);
  return locationOptions.filter(s=>s.source==='gtfs' && s.served).flatMap(s=>{
    const other=pointFor(s), n=normalize(s.name);
    if (!other || n.length < 3 || !(name.includes(n) || n.includes(name))) return [];
    const km=haversineKm(p.lat,p.lng,other.lat,other.lng);
    if(km>0.75) return [];
    const mode=s.id.startsWith('CMRL-')?'metro':s.id.startsWith('SRR-')?'train':'bus';
    if(!seed.modes.includes(mode)) return [];
    return [{stop:s,score:km+(name===n?0:0.15)+(mode===seed.modes[0]?0:0.25)}];
  }).sort((a,b)=>a.score-b.score).slice(0,3).map(x=>x.stop);
}
// Search a specific mode independently. Nearby bus alternatives are legitimate boarding
// candidates, not assumed pedestrian connections. Exact selected stops are kept first.
export function candidatesForMode(stop: LocationOption | undefined, mode: 'bus'|'metro'|'train'): LocationOption[] {
  if(!stop || stop.city!=='Chennai') return [];
  const prefix=mode==='bus'?'MTC-':mode==='metro'?'CMRL-':'SRR-';
  const selected=stop.source==='gtfs'&&stop.id.startsWith(prefix)&&stop.served?[stop]:[];
  let anchor=pointFor(stop);
  if(!anchor) return [];
  // Hub coordinates are illustrative; use the corresponding published metro location
  // for nearby bus matching where a station is identified (e.g. Egmore).
  const station=metroStation(stop);
  if(mode==='bus' && stop.source==='seed' && station) {
    const hub=anchor;
    const candidates=locationOptions.filter(s=>s.source==='gtfs'&&s.served&&s.id.startsWith('CMRL-')&&metroStation(s)===station)
      .flatMap(s=>{const p=pointFor(s);return p?[{p,km:haversineKm(hub.lat,hub.lng,p.lat,p.lng)}]:[];}).sort((a,b)=>a.km-b.km);
    if(candidates[0]&&candidates[0].km<=0.75) anchor=candidates[0].p;
  }
  const searchPoint=anchor;
  const exact=scheduledCandidates(stop).filter(s=>s.id.startsWith(prefix)).filter(s=>{const p=pointFor(s);return p&&haversineKm(searchPoint.lat,searchPoint.lng,p.lat,p.lng)<=0.75;});
  if(mode==='metro') return [...new Map([...selected,...exact].map(s=>[s.id,s])).values()];
  const nearby=locationOptions.filter(s=>s.source==='gtfs' && s.served && s.id.startsWith(prefix)).flatMap(s=>{
    const p=pointFor(s); if(!p) return [];
    const km=haversineKm(searchPoint.lat,searchPoint.lng,p.lat,p.lng);
    return km<=0.75?[{s,km}]:[];
  }).sort((a,b)=>a.km-b.km).map(x=>x.s);
  return [...new Map([...selected,...exact,...nearby].map(s=>[s.id,s])).values()].slice(0,4);
}
export function sampleHub(id:string|undefined) {return TAMIL_NADU_TRANSIT_STOPS.find(s=>s.id===id);}
export function scheduledPoint(id:string) {return pointFor(byGtfsId.get(id));}
export function demoRoutes(origin: LocationOption, destination: LocationOption, modes: string): RouteOption[] {
  const a = TAMIL_NADU_TRANSIT_STOPS.find(s => s.id === origin.id);
  const b = TAMIL_NADU_TRANSIT_STOPS.find(s => s.id === destination.id);
  if (!a || !b || a.id === b.id) return [];
  const allowed = modes.split(',');
  const names: Record<string, string> = { metro: 'Metro', bus: 'Bus', train: 'Train', walk: 'Walk', multimodal: 'Metro + walk' };
  return planAccessibleRoutes(a, b, { mobilityProfile: 'general', stepFreeOnly: false, avoidStairs: false, requireRampOrLift: false, audioGuidance: false, largeText: false, highContrast: false })
    .filter(r => allowed.includes('all') || allowed.includes(r.mode === 'walk' ? 'walking' : r.mode === 'multimodal' ? 'metro' : r.mode))
    .map(r => ({
      id: r.id, title: `${names[r.mode] ?? r.mode} journey (illustrative)`, mode: names[r.mode] ?? r.mode,
      duration_minutes: r.durationMin, distance_km: r.distanceKm, accessible: false, crowd_level: 'unknown', is_demo: true,
      data_source: 'Tamil Nadu demo dataset',
      notes: ['Demo corridor estimate based on the supplied hub dataset; no confirmed service, actual route or accessibility.',
        `From ${a.name} to ${b.name}.`,
        `Origin listed lines: ${a.lines.join(', ')}.`, `Destination listed lines: ${b.lines.join(', ')}.`,
        'Listed lines and facilities are sample records, not independently verified. Confirm actual services with the operator.'],
    }));
}

export type Leg = {trip_id:string; origin_stop_id:string; destination_stop_id:string; route_type: string; route_name: string; origin_stop_name: string; destination_stop_name: string; scheduled_departure: string; scheduled_arrival: string};
export type ScheduledJourney = { legs: Leg[]; transfers: number; duration_minutes: number; warnings?: string[] };
export type ScheduledResponse = {results: ScheduledJourney[]; message?: string; status: string};
const gtfsModes: Record<string, string> = {'0':'Tram', '1':'Metro', '2':'Train', '3':'Bus', '4':'Ferry'};
const modeFor = (type: string) => gtfsModes[type] ?? 'Transit';
const clock = (s: string) => new Date(s).toLocaleTimeString('en-IN', {timeZone: 'Asia/Kolkata', hour:'2-digit',minute:'2-digit'});
export function scheduledRoutes(data: ScheduledResponse, modes: string): RouteOption[] {
  const allowed = modes.split(',');
  return (data.results ?? []).filter(j => j.legs.length && (allowed.includes('all') || j.legs.every(l => allowed.includes(modeFor(l.route_type).toLowerCase())))).map((j,i) => ({
    id: `gtfs-${j.legs.map(l=>l.trip_id+":"+l.origin_stop_id+":"+l.destination_stop_id).join("|")}-${i}`, title: j.legs.map(l => l.route_name || modeFor(l.route_type)).join(' → '),
    mode: [...new Set(j.legs.map(l => modeFor(l.route_type)))].join(' + '), duration_minutes: j.duration_minutes,
    distance_km: null, accessible: false, crowd_level: 'unknown', is_demo: false, data_source: 'Chennai GTFS timetable',
    transfers:j.transfers, legs:j.legs,
    notes: ['Scheduled, not live; accessibility and route distance are unverified.', `${j.transfers} transfer(s). Times in IST.`,
      ...j.legs.map(l => `${l.route_name}: ${l.origin_stop_name} → ${l.destination_stop_name}, ${clock(l.scheduled_departure)}–${clock(l.scheduled_arrival)}`), ...(j.warnings ?? [])],
  }));
}
