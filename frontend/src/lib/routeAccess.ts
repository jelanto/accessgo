import type { RouteOption } from './api';
export const physicalPreferences = [
  {id:'stepFree', label:'Ramps and lifts (step-free)', detail:'Ramps and lifts at metro stations'},
  {id:'wheelchair',label:'Wheelchair',detail:'Wheelchair spaces in metro trains'},
  {id:'accessibleToilets',label:'Accessible station toilets',detail:'Accessible toilets at metro stations'},
] as const;
export const uiPreferences = [
  {id:'highContrast',label:'High contrast',description:'Improve text and control visibility.'},
  {id:'largeText',label:'Large text',description:'Make the interface easier to read.'},
  {id:'voiceGuidance',label:'Voice guidance',description:'Speak locations and hear route details.'},
] as const;
export const hasPhysicalNeeds = (prefs:Record<string,boolean>)=>physicalPreferences.some(p=>prefs[p.id]);
// The CMRL supplement documents network design, not real-time equipment operation.
// No other supplied service has enough evidence to match these physical requirements.
const evidence:Record<string,string>={stepFree:'Step-free station design (ramps and lifts)',wheelchair:'Wheelchair spaces in trains',accessibleToilets:'Accessible station toilets'};
export const supportsPreference = (route:RouteOption,id:string)=>!route.is_demo && !!evidence[id] && !!route.metro_schedule?.facilities.includes(evidence[id]);
export const matchesPreferences = (route:RouteOption,prefs:Record<string,boolean>)=>physicalPreferences.every(p=>!prefs[p.id]||supportsPreference(route,p.id));
export const selectedFacilities = (route:RouteOption,prefs:Record<string,boolean>)=>physicalPreferences.filter(p=>prefs[p.id]&&supportsPreference(route,p.id));
