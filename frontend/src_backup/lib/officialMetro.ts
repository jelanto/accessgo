import type { LocationOption } from './transitData';
import type { RouteOption } from './api';

export const METRO_PLANNER = 'https://travelplanner.chennaimetrorail.org/';
export const METRO_TIMETABLE = 'https://chennaimetrorail.org/wp-content/uploads/2026/11/First-and-last-train-timings_terminal_w.e.f.-24.11.2026.pdf';
export const METRO_ACCESS = 'https://chennaimetrorail.org/facilities-for-differently-abled-people/';
export const METRO_LINE_SOURCE = 'https://chennaimetrorail.org/bd-category/business-development/to-know-station-wise/';
export const BUS_PLANNER = 'https://mtcbus.tn.gov.in/';

// Operator-published frequency timetable, effective 24 Nov 2026. Not a stop-level feed.
export type MetroSchedule = {
  from: string; to: string; towards: string; hours: string; weekday: string; holiday: string;
  facilities: string[]; stationLinks: { label: string; url: string; detail: string }[];
};
const green = ['Central','Egmore','Nehru Park','Kilpauk','Pachaiyappa','Shenoy Nagar','Anna Nagar East','Anna Nagar Tower','Thirumangalam','Koyambedu','CMBT','Arumbakkam','Vadapalani','Ashok Nagar','Ekkattuthangal','Alandur','St. Thomas Mount'];
const blue = ['Wimco Nagar Depot','Wimco Nagar','Thiruvotriyur Theradi','Thiruvotriyur','Kaladipet','Tollgate','New Washermenpet','Tondiarpet','Theagaraya College','Washermenpet','Mannadi','High Court','Central','Government Estate','LIC','Thousand Lights','AG-DMS','Teynampet','Nandanam','Saidapet','Little Mount','Guindy','Alandur','Nanganallur Road','Meenambakkam','Airport'];
const norm = (s:string) => s.toLowerCase().replace(/[^a-z0-9]/g,'');
const seedStations: Record<string,string> = {'chennai-central':'Central','egmore-station':'Egmore','alandur-metro':'Alandur','guindy-metro':'Guindy','chennai-airport':'Airport','anna-nagar-tower':'Anna Nagar Tower','koyambedu-cmbt':'CMBT'};
const stationDetails:Record<string,string>={Alandur:'Station lists lifts, wheelchairs and accessible ticket counters. Towards Central: platform 4.',Egmore:'Station lists street/concourse/platform lifts, wheelchairs and accessible ticket counters. Lift access at A2 and B1.'};
const stationUrls: Record<string,string> = {Alandur:'https://chennaimetrorail.org/station-information/arignar-anna-alandur-metro/',Egmore:'https://chennaimetrorail.org/station-information/egmore-metro/'};
export function metroStation(stop: LocationOption | undefined): string | undefined {
  if(!stop) return;
  if(stop.source==='seed') return seedStations[stop.id];
  if(!stop.id.startsWith('CMRL-')) return;
  const name=norm(stop.name);
  if(name.includes('koyambedu') && name.includes('depot')) return;
  const alias: Record<string,string> = {'centralmetro':'Central','stthomasmount':'St. Thomas Mount','thomasmount':'St. Thomas Mount','thiruvottriyur':'Thiruvotriyur','thiruvottriyurtheradi':'Thiruvotriyur Theradi','thiyagarayacollege':'Theagaraya College','ekkattuthangal':'Ekkattuthangal'};
  const match = Object.entries(alias).sort((a,b)=>b[0].length-a[0].length).find(([a])=>name.includes(a));
  if(match) return match[1];
  if(name.startsWith('ota')) return 'Nanganallur Road';
  return [...new Set([...green,...blue])].sort((a,b)=>b.length-a.length).find(s=>name.includes(norm(s)));
}
const facilities = ['Step-free station design (ramps and lifts)','Wheelchair spaces in trains','Tactile guidance paths','Audio announcements','Accessible station toilets'];
export function officialMetroRoutes(from: LocationOption | undefined,to: LocationOption | undefined): RouteOption[] {
  const a=metroStation(from), b=metroStation(to);
  if(!a||!b||a===b) return [];
  const result:RouteOption[]=[];
  const add=(title:string,towards:string,weekday:string,holiday:string)=>{
    result.push({id:`cmrl-${title}-${a}-${b}`,title,mode:'Metro',duration_minutes:null,distance_km:null,accessible:false,crowd_level:'unknown',is_demo:false,data_source:'CMRL frequency timetable (24 Nov 2026)',transfers:0,notes:[],metro_schedule:{from:a,to:b,towards,hours:'05:00–23:00 (general operating window, IST)',weekday,holiday,facilities,stationLinks:[a,b].flatMap(s=>stationUrls[s]?[{label:s+' station facilities',url:stationUrls[s],detail:stationDetails[s]}]:[])}});
  };
  if(green.includes(a)&&green.includes(b)) {
    const ai=green.indexOf(a),bi=green.indexOf(b);
    const shared=ai<=green.indexOf('Alandur')&&bi<=green.indexOf('Alandur');
    add(shared?'CMRL Green Line / inter-corridor':'CMRL Green Line',ai>bi?'Chennai Central':shared?'St. Thomas Mount or Airport (via Green Line)':'St. Thomas Mount',shared?'Peak: 6 min; off-peak: 7 min; 22:00–23:00: 15 min':'Peak: 12 min; off-peak: 14 min; 22:00–23:00: 30 min',shared?'Peak: 7 min; off-peak: 10 min; 22:00–23:00: 15 min':'Peak: 14 min; off-peak: 20 min; 22:00–23:00: 30 min');
  }
  if(blue.includes(a)&&blue.includes(b)) {
    const ai=blue.indexOf(a),bi=blue.indexOf(b);
    add('CMRL Blue Line',ai>bi?'Wimco Nagar Depot':'Chennai Airport','Peak: 6 min; off-peak: 7 min; 22:00–23:00: 15 min','Peak: 7 min; off-peak: 10 min; 22:00–23:00: 15 min');
  }
  // Airport inter-corridor service runs along Green Line up to Alandur.
  if((a==='Airport' && green.includes(b)&&b!=='St. Thomas Mount')||(b==='Airport'&&green.includes(a)&&a!=='St. Thomas Mount')){
    add('CMRL Airport inter-corridor',a==='Airport'?'Chennai Central via CMBT':'Chennai Airport via CMBT','Peak: 12 min; off-peak: 14 min; 22:00–23:00: 30 min','Peak: 14 min; off-peak: 20 min; 22:00–23:00: 30 min');
  }
  // The two published lines interchange at Central and Alandur. Add a
  // single-transfer itinerary if no direct service was found. No exact
  // departures or transfer duration are inferred from the frequency table.
  if(!result.length && (green.includes(a)||blue.includes(a)) && (green.includes(b)||blue.includes(b))) {
    const firstGreen=green.includes(a);
    const first=firstGreen?green:blue, second=firstGreen?blue:green;
    const junction=['Central','Alandur'].sort((x,y)=>(Math.abs(first.indexOf(a)-first.indexOf(x))+Math.abs(second.indexOf(b)-second.indexOf(x)))-(Math.abs(first.indexOf(a)-first.indexOf(y))+Math.abs(second.indexOf(b)-second.indexOf(y))))[0];
    const direction=(line:string[],from:string,to:string)=>line.indexOf(from)>line.indexOf(to)?(line===green?'Chennai Central':'Wimco Nagar Depot'):(line===green?'St. Thomas Mount':'Chennai Airport');
    add(firstGreen?'CMRL Green Line → Blue Line':'CMRL Blue Line → Green Line',`${direction(first,a,junction)}; change at ${junction} to ${direction(second,junction,b)}`,'Blue Line: peak 6 min, off-peak 7 min; Green Line: frequency varies by branch (6–14 min before 22:00). Late evening 15–30 min.','Blue Line: peak 7 min, off-peak 10 min; Green Line: frequency varies by branch (7–20 min before 22:00). Late evening 15–30 min.');
    result[0].transfers=1;
  }
  return result;
}
