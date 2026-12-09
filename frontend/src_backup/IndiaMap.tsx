import { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { findLocation, pointFor, scheduledPoint, type MapPoint, type MapSegment } from './lib/transitData';
import type { RouteOption } from './lib/api';
const center:[number,number]=[10.7905,78.7047];
const markerIcon=L.icon({iconUrl:'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',iconRetinaUrl:'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',shadowUrl:'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',iconSize:[25,41],iconAnchor:[12,41]});
function Fit({points}:{points:[number,number][]}){
  const map=useMap();
  useEffect(()=>{if(points.length===1)map.setView(points[0],14);else if(points.length>1)map.fitBounds(L.latLngBounds(points),{padding:[30,30],maxZoom:14});else map.setView(center,7);},[map,points]);
  return null;
}
export default function IndiaMap({origin,destination,route}:{origin:string;destination:string;route?:RouteOption}){
  const {markers,segments,bounds}=useMemo(()=>{
    const markers:MapPoint[]=[];
    const a=pointFor(findLocation(origin)), b=pointFor(findLocation(destination));
    if(a)markers.push({...a,name:`Source: ${a.name}`});
    if(b)markers.push({...b,name:`Destination: ${b.name}`});
    for(const leg of route?.legs??[]){
      for(const [id,label] of [[leg.origin_stop_id,'Board'],[leg.destination_stop_id,'Alight']]){
        const p=scheduledPoint(id);if(p&&!markers.some(x=>x.lat===p.lat&&x.lng===p.lng))markers.push({...p,name:`${label}: ${p.name}`});
      }
    }
    const segments:MapSegment[]=route?.map_segments?.length?[...route.map_segments]:[];
    if(route?.geometry?.length&&route.geometry.length>1)segments.push({kind:'road network',points:route.geometry});
    if(!segments.length&&a&&b&&route)segments.push({kind:'stop connection',points:[[a.lat,a.lng],[b.lat,b.lng]]});
    if(route?.geometry?.length){
      const first=route.geometry[0],last=route.geometry[route.geometry.length-1];
      if(!a)markers.push({name:`Geocoded source: ${origin}`,lat:first[0],lng:first[1]});
      if(!b)markers.push({name:`Geocoded destination: ${destination}`,lat:last[0],lng:last[1]});
    }
    const bounds:[number,number][]=[...markers.map(p=>[p.lat,p.lng] as [number,number]),...segments.flatMap(s=>s.points)];
    return {markers,segments,bounds};
  },[origin,destination,route]);
  return <section className="map-panel" aria-label="Selected journey map">
    <div className="map-heading"><div><span className="eyebrow muted">YOUR JOURNEY</span><h2>Journey map</h2></div><span className="map-live-label">OpenStreetMap</span></div>
    <p className="map-status" role="status">{route?`Showing: ${route.title}. Open another route's details to view it here.`:markers.length?'Map follows your selected locations automatically.':'Select your source and destination above to see them here.'}</p>
    <div className="map-canvas"><MapContainer center={center} zoom={7} scrollWheelZoom style={{height:'100%',width:'100%'}}>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
      <Fit points={bounds}/>
      {markers.map((p,i)=><Marker key={`${p.name}-${i}`} position={[p.lat,p.lng]} icon={markerIcon}><Popup>{p.name}</Popup></Marker>)}
      {segments.map((s,i)=><Polyline key={`${s.kind}-${i}`} positions={s.points} pathOptions={{color:s.kind==='stop connection'?'#b8754d':'#176b59',weight:4,dashArray:s.kind==='stop connection'?'7 9':undefined}}/>) }
    </MapContainer></div>
    {segments.some(s=>s.kind==='published shape')&&<p className="map-status">Solid green: published GTFS route shape, not live tracking.</p>}
    {segments.some(s=>s.kind==='road network')&&<p className="map-status">Solid green: estimated road-network route.</p>}
    {segments.some(s=>s.kind==='stop connection')&&<p className="map-status">Dashed orange: straight-line connection only. Exact path geometry is unavailable; do not use this line for navigation.</p>}
    <p className="map-disclaimer">Map tiles require internet. Routes and markers do not verify wheelchair access, traffic, fares or operating status.</p>
  </section>;
}
