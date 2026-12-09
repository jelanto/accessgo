import data from '../data/metroFares.json';
import published from '../data/currentMetroFares.json';
import type { RouteOption } from './api';
import { locationOptions } from './transitData';
import { metroStation } from './officialMetro';
const zone = data.zone as Record<string,string>;
const fares = data.fares as Record<string,number>;
const current=published.fares as Record<string,Record<string,number>>;
const byName = new Map<string,string>();
const stopNames=new Map<string,string>();
for (const s of locationOptions) { const name=metroStation(s); if(name && zone[s.id]) {byName.set(name,zone[s.id]);stopNames.set(s.id,name);} }
export function routeFare(route:RouteOption): string {
  if(route.metro_schedule) {
    const {from,to}=route.metro_schedule;
    const currentFare=current[from]?.[to];
    if(currentFare!=null) return `₹${currentFare} (CMRL single-journey fare, 9 Oct 2026)`;
    const value=fares[`${byName.get(from)}|${byName.get(to)}`];
    if(value!=null&&value>0) return `₹${value} (older GTFS fare record; current fare not verified)`;
  }
  if(route.legs?.length===1 && route.legs[0].route_type==='1') {
    const l=route.legs[0],from=stopNames.get(l.origin_stop_id),to=stopNames.get(l.destination_stop_id);
    const currentFare=from&&to?current[from]?.[to]:undefined;
    if(currentFare!=null) return `₹${currentFare} (CMRL single-journey fare, 9 Oct 2026)`;
    const value=fares[`${zone[l.origin_stop_id]}|${zone[l.destination_stop_id]}`];
    if(value!=null&&value>0) return `₹${value} (older GTFS fare record; current fare not verified)`;
  }
  return 'Fare not supplied in the available route data';
}
