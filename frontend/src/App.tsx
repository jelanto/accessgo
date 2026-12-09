
import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  Accessibility,
  Accessibility as AccessibilityIcon,
  ArrowDownUp,
  ArrowRight,
  Bell,
  BusFront,
  Check,
  ChevronRight,
  Clock3,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  ShieldCheck,
  Ticket,
  TrainFront,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { supabase, supabaseConfigured } from './lib/supabase';
import { api, RouteOption, Trip, wakeBackend } from './lib/api';
import { listSavedTrips, insertSavedTrip, deleteSavedTrip, clearSavedTripPreferences } from './lib/savedTrips';
import { groupRoutes, type RouteGroup } from './lib/routeGroups';
import LocationDropdown from './components/LocationDropdown';
import { demoRoutes, findLocation, locationOptions, initialOrigin, initialDestination, placeName, scheduledRoutes, candidatesForMode } from './lib/transitData';
import { officialMetroRoutes } from './lib/officialMetro';
import RouteFacilities from './components/RouteFacilities';
import NearbyBusDepartures from './components/NearbyBusDepartures';
import VoiceJourney, { type VoiceBookRequest } from './components/VoiceJourney';
import BookingDialog from './components/BookingDialog';
import TicketCard from './components/TicketCard';
import { speakText, cancelSpeech, spell, getSpeechRate, setSpeechRate, englishVoices, getVoiceName, setVoiceName } from './lib/voice';
import { bookingSpeech, formatDeparture, isBookable, type Booking } from './lib/booking';
import { listBookings, cancelBooking as cancelStoredBooking, quickBook } from './lib/bookingStore';
import { physicalPreferences, uiPreferences, hasPhysicalNeeds, matchesPreferences, selectedFacilities } from './lib/routeAccess';
import { routeFare } from './lib/routeFare';

type Session = { access_token: string; user: { id: string; email?: string } } | null;

const ACCESSIBILITY_OPTIONS = [...physicalPreferences.map(p=>({id:p.id,label:p.label,description:p.detail+' where documented.'})),...uiPreferences];
const DEFAULT_PREFERENCES: Record<string, boolean> = {stepFree:false,wheelchair:false,accessibleToilets:false,highContrast:false,largeText:false,voiceGuidance:false};
const PREFS_STORAGE_KEY = 'accessgo.accessibilityPreferences.v3';
function loadPreferences(): Record<string, boolean> {
  try {const old=JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY)??localStorage.getItem('accessgo.accessibilityPreferences.v2')??'{}')??{};
    return Object.fromEntries(ACCESSIBILITY_OPTIONS.map(({id})=>[id,typeof old[id]==='boolean'?old[id]:DEFAULT_PREFERENCES[id]]));
  } catch {return {...DEFAULT_PREFERENCES};}
}
function googleSignInPending(){try{if(sessionStorage.getItem('accessgo.googlePending')==='1'){sessionStorage.removeItem('accessgo.googlePending');return true;}}catch{}return false;}
const scheduleTime = (value: string) => new Date(value).toLocaleString('en-IN', {timeZone:'Asia/Kolkata', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});

export default function App() {
  const [session, setSession] = useState<Session>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authReason, setAuthReason] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [origin, setOrigin] = useState(initialOrigin);
  const [destination, setDestination] = useState(initialDestination);
  const [preferences, setPreferences] = useState<Record<string, boolean>>(loadPreferences);
  const preferencesRef=useRef(preferences);preferencesRef.current=preferences;
  
  const highContrast = preferences.highContrast;
  const [transportMode, setTransportMode] = useState('all');
  const [allRoutes, setRoutes] = useState<RouteGroup[]>([]);
  const matchedRoutes=allRoutes.filter(r=>matchesPreferences(r,preferences));
  const otherRoutes=allRoutes.filter(r=>!matchesPreferences(r,preferences));
  const [showOtherRoutes,setShowOtherRoutes]=useState(false);
  const routes=showOtherRoutes?[...matchedRoutes,...otherRoutes]:matchedRoutes;
  const [expandedRouteId, setExpandedRouteId] = useState<string | null>(null);
  const [nearbyBusOrigin,setNearbyBusOrigin]=useState('');
  const [guestTrips, setGuestTrips] = useState<Trip[]>(() => {
    try { return JSON.parse(localStorage.getItem('accessgo.savedTrips') ?? '[]') as Trip[]; }
    catch { return []; }
  });
  const [cloudTrips, setCloudTrips] = useState<Trip[]>([]);
  const [cloudOwner,setCloudOwner]=useState<string|null>(null);
  const userId=session?.user.id??null;
  const userRef=useRef(userId); userRef.current=userId;
  const [tripLoading,setTripLoading]=useState(false);
  const [tripError,setTripError]=useState('');
  const [tripRefresh,setTripRefresh]=useState(0);
  const [savingTrip,setSavingTrip]=useState(false);
  const saveLock=useRef(false);
  const [editingTrip,setEditingTrip]=useState<string|null>(null);
  const tripEditLock=useRef(false);
  const [tripMessage,setTripMessage]=useState('');
  const trips = session && cloudOwner===userId ? cloudTrips : [];
  const [importingGuest,setImportingGuest]=useState(false);
  const [busy, setBusy] = useState(false);
  const searchRef=useRef<AbortController|null>(null);
  const [searched,setSearched]=useState(false);
  function cancelSearch(){searchRef.current?.abort();searchRef.current=null;setBusy(false);setSearchNotice('Search cancelled. You can change preferences and search again.');}
  useEffect(()=>()=>{searchRef.current?.abort();},[]);
  const [searchNotice,setSearchNotice]=useState('');
  const [notice,setInlineNotice]=useState('');
  const [notifications,setNotifications]=useState<{id:string;text:string;time:string;read:boolean}[]>(()=>{
    try { const data=JSON.parse(localStorage.getItem('accessgo.notifications.v1')??'[]'); return Array.isArray(data)?data.filter(n=>n&&typeof n.text==='string'&&typeof n.id==='string').slice(0,30):[]; } catch {return [];}
  });
  const [notificationsOpen,setNotificationsOpen]=useState(false);
  const bellRef=useRef<HTMLButtonElement>(null);
  const panelRef=useRef<HTMLDivElement>(null);
  const unread=notifications.filter(n=>!n.read).length;
  function notify(text:string){if(!text)return;setNotifications(old=>[{id:crypto.randomUUID?.()??String(Date.now())+Math.random(),text,time:new Date().toISOString(),read:false},...old].slice(0,30));}
  function setNotice(text:string){setInlineNotice(text);if(text)notify(text);}
  useEffect(()=>{try{localStorage.setItem('accessgo.notifications.v1',JSON.stringify(notifications));}catch{}},[notifications]);
  useEffect(()=>{if(!notificationsOpen)return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){setNotificationsOpen(false);bellRef.current?.focus();}};const outside=(e:PointerEvent)=>{if(!panelRef.current?.contains(e.target as Node)&&!bellRef.current?.contains(e.target as Node))setNotificationsOpen(false);};document.addEventListener('keydown',close);document.addEventListener('pointerdown',outside);return()=>{document.removeEventListener('keydown',close);document.removeEventListener('pointerdown',outside);};},[notificationsOpen]);
  const [activeTab, setActiveTab] = useState<
    'journey' | 'saved' | 'bookings' | 'accessibility'
  >('journey');
  const [bookings,setBookings]=useState<Booking[]>([]);
  const [bookingOwner,setBookingOwner]=useState<string|null|undefined>(undefined);
  const [bookingsLoading,setBookingsLoading]=useState(false);
  const [bookingsError,setBookingsError]=useState('');
  const [bookingsRefresh,setBookingsRefresh]=useState(0);
  const [cancellingId,setCancellingId]=useState<string|null>(null);
  const [bookingRoute,setBookingRoute]=useState<RouteGroup|null>(null);
  const [openTicketId,setOpenTicketId]=useState<string|null>(null);
  const [speechRate,setRate]=useState(getSpeechRate);
  const [voiceName,setVoice]=useState(getVoiceName);
  const [voices,setVoices]=useState(()=>englishVoices().map(v=>({name:v.name,local:v.localService,lang:v.lang})));
  useEffect(()=>{if(!('speechSynthesis' in window))return;const load=()=>setVoices(englishVoices().map(v=>({name:v.name,local:v.localService,lang:v.lang})));load();window.speechSynthesis.addEventListener?.('voiceschanged',load);return()=>window.speechSynthesis.removeEventListener?.('voiceschanged',load);},[]);
  const visibleBookings=bookingOwner===userId?bookings:[];
  const upcomingBookings=visibleBookings.filter(b=>b.status==='confirmed'&&Date.parse(b.departure_at)>Date.now()-30*60_000).sort((a,b)=>a.departure_at.localeCompare(b.departure_at));
  const pastBookings=visibleBookings.filter(b=>!upcomingBookings.includes(b));

  useEffect(()=>{const controller=new AbortController();void api.transitStatus(controller.signal).catch(()=>{});return()=>controller.abort();},[]);

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session as Session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, next) => {
        setSession(next as Session);
        if(event==='SIGNED_OUT'){
          setGoogleBusy(false);setAuthOpen(false);
        }else if(event==='SIGNED_IN'&&next){
          setGoogleBusy(false);setAuthOpen(false);if(googleSignInPending())notify('Signed in successfully.');
        }
      }
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setTripError('');setTripMessage('');setCloudTrips([]);setCloudOwner(userId);
    if (!userId) {setTripLoading(false);return;}
    const controller=new AbortController(); let active=true;
    const timer=window.setTimeout(()=>controller.abort(),15000);
    setTripLoading(true);
    listSavedTrips(userId,controller.signal)
      .then(rows=>{if(active)setCloudTrips(old=>[...old.filter(t=>!rows.some(r=>r.id===t.id)),...rows].sort((a,b)=>b.created_at.localeCompare(a.created_at)));})
      .catch(e=>{if(active)setTripError(controller.signal.aborted?'Loading saved journeys timed out. Try Refresh.':`Could not load saved journeys: ${e instanceof Error?e.message:String(e)}`);})
      .finally(()=>{clearTimeout(timer);if(active)setTripLoading(false);});
    return ()=>{active=false;clearTimeout(timer);controller.abort();};
  }, [userId,tripRefresh]);

  useEffect(() => {
    const controller=new AbortController(); let active=true;
    setBookingsError('');setBookingsLoading(true);
    listBookings(userId,controller.signal)
      .then(rows=>{if(active){setBookings(rows);setBookingOwner(userId);}})
      .catch(e=>{if(active){setBookings([]);setBookingOwner(userId);setBookingsError(`Could not load bookings: ${e instanceof Error?e.message:String(e)}`);}})
      .finally(()=>{if(active)setBookingsLoading(false);});
    return ()=>{active=false;controller.abort();};
  }, [userId,bookingsRefresh]);

  // Departure reminders: one in-app notification (and spoken, with voice guidance) 30 minutes before.
  useEffect(()=>{
    const check=()=>{
      let seen:string[]=[];try{seen=JSON.parse(localStorage.getItem('accessgo.bookingReminders.v1')??'[]');}catch{}
      const due=upcomingBookings.filter(b=>{const mins=(Date.parse(b.departure_at)-Date.now())/60000;return mins>0&&mins<=30&&!seen.includes(b.id);});
      if(!due.length)return;
      for(const b of due){const mins=Math.round((Date.parse(b.departure_at)-Date.now())/60000);const text=`Reminder: ${b.route_title} from ${b.origin} departs in ${mins} minute${mins===1?'':'s'}. Booking ${b.reference}.`;notify(text);if(preferencesRef.current.voiceGuidance)void speakText(text);}
      try{localStorage.setItem('accessgo.bookingReminders.v1',JSON.stringify([...seen,...due.map(b=>b.id)].slice(-50)));}catch{}
    };
    check();const timer=window.setInterval(check,60_000);return()=>clearInterval(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[bookings,bookingOwner]);

  useEffect(()=>{
    if(!userId)return;
    let pending:{action:'save'|'book';from:string;to:string;mode:string;routeTitle:string|null;at:number}|null=null;
    try{pending=JSON.parse(sessionStorage.getItem('accessgo.afterSignIn')??'null');sessionStorage.removeItem('accessgo.afterSignIn');}catch{}
    if(!pending||Date.now()-pending.at>15*60_000||!pending.from||!pending.to)return;
    const p=pending;
    setOrigin(p.from);setDestination(p.to);setTransportMode(p.mode||'all');setActiveTab('journey');
    void searchRoutes(undefined,{from:p.from,to:p.to,prefs:preferencesRef.current,mode:p.mode||'all',savedTitle:p.routeTitle??undefined,silent:true}).then(found=>{
      const route=p.routeTitle?found.find(r=>r.title===p.routeTitle):undefined;
      const msg=route?(p.action==='book'?'Signed in. The booking form is open for your route.':'Signed in. Your route is open; choose Save this journey.'):'Signed in. Your search has been restored; choose your route again.';
      setNotice(msg);if(preferencesRef.current.voiceGuidance)void speakText(msg);
      if(route&&p.action==='book')setBookingRoute(route);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[userId]);
  async function importGuestTrips(){
    if(!userId||importingGuest)return;
    setImportingGuest(true);setTripError('');
    let moved=0;
    try{
      for(const t of guestTrips){const row=await insertSavedTrip(userId,{...t,id:crypto.randomUUID()},new AbortController().signal);setCloudTrips(old=>[row,...old]);moved++;}
      setGuestTrips([]);localStorage.removeItem('accessgo.savedTrips');
      const msg=`${moved} journey${moved===1?'':'s'} moved to your account.`;setTripMessage(msg);notify(msg);
    }catch(e){setGuestTrips(old=>old.slice(moved));setTripError(`Could not move all journeys: ${e instanceof Error?e.message:String(e)}`);}
    finally{setImportingGuest(false);}
  }

  function addBooking(b:Booking){setBookingOwner(userId);setBookings(old=>[b,...old.filter(x=>x.id!==b.id)]);notify(`Seats booked: ${b.route_title}, ${formatDeparture(b.departure_at)}. Reference ${b.reference}.`);}
  async function voiceBook(req:VoiceBookRequest){
    const booking=await quickBook({userId,route:req.route,choice:req.choice,passengers:req.passengers,prefs:req.prefs,origin:req.origin,destination:req.destination,assistance:req.assistance,firstLegSeats:req.firstLegSeats});
    addBooking(booking);setOpenTicketId(booking.id);
    return booking;
  }
  async function cancelBookingById(b:Booking){
    if(cancellingId)return;
    if(!window.confirm(`Cancel booking ${b.reference} for ${b.route_title} on ${formatDeparture(b.departure_at)}? Your seats will be released.`))return;
    setCancellingId(b.id);setBookingsError('');
    try{const updated=await cancelStoredBooking(userId,b.id);setBookings(old=>old.map(x=>x.id===b.id?updated:x));const msg=`Booking ${b.reference} cancelled. Seats released.`;notify(msg);if(preferences.voiceGuidance)void speakText(msg);}
    catch(e){const msg=`Could not cancel booking: ${e instanceof Error?e.message:String(e)}`;setBookingsError(msg);if(preferences.voiceGuidance)void speakText(msg);}
    finally{setCancellingId(null);}
  }

  useEffect(() => { wakeBackend(); }, []);

  useEffect(() => {
    try { localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences)); }
    catch { setNotice('Could not save accessibility preferences in this browser.'); }
    document.documentElement.classList.toggle('accessgo-large-text', !!preferences.largeText);
    return () => {
      document.documentElement.classList.remove('accessgo-large-text', 'accessgo-reduced-motion');
    };
  }, [preferences]);

  function togglePreference(id: string, value: boolean) {
    setPreferences((current) => ({ ...current, [id]: value }));
    setExpandedRouteId(null);setShowOtherRoutes(false);
  }

  function routeSpeech(route: RouteOption,prefs:Record<string,boolean>) {
    const legs=route.legs?.map(l=>`${l.route_name}, board ${l.origin_stop_name} at ${scheduleTime(l.scheduled_departure)}, alight ${l.destination_stop_name} at ${scheduleTime(l.scheduled_arrival)}`).join('. ')??'';
    const metro=route.metro_schedule;
    const timing=metro?`Board ${metro.from}, towards ${metro.towards}, alight ${metro.to}. Service hours ${metro.hours}. Monday to Saturday ${metro.weekday}. Sundays and holidays ${metro.holiday}.`:legs;
    const facilities=selectedFacilities(route,prefs).map(p=>p.detail).join(', ');
    return `${route.title}. ${route.mode}. ${timing}. ${route.duration_minutes!=null?route.duration_minutes+' minutes.':''} Fare: ${routeFare(route)}. ${facilities?'Selected facilities: '+facilities+'. Current equipment operation is not checked.':''} ${route.is_demo?'Illustrative estimate only.':route.legs?.length?'Scheduled times, not live.':''}`;
  }
  function speakRoute(route: RouteOption) {
    if (!('speechSynthesis' in window)) {setNotice('Voice guidance is not supported by this browser.');return;}
    cancelSpeech();void speakText(routeSpeech(route,preferences));setNotice('Reading route details aloud.');
  }
  function rankRoutes(items: RouteOption[]) {
    return [...items].sort((a,b)=>Number(a.is_demo)-Number(b.is_demo)||(a.transfers??0)-(b.transfers??0)||(a.duration_minutes??Infinity)-(b.duration_minutes??Infinity));
  }

  useEffect(() => {
    try { localStorage.setItem('accessgo.savedTrips', JSON.stringify(guestTrips)); }
    catch { setNotice('Could not save journeys in this browser. Check browser storage settings.'); }
  }, [guestTrips]);

  const originValue=origin, destinationValue=destination, currentPreferences=preferences, selectedTransportMode=transportMode;
  async function searchRoutes(e?: FormEvent, voice?: {from:string;to:string;prefs:Record<string,boolean>;mode?:string;savedTitle?:string;silent?:boolean}): Promise<RouteGroup[]> {
    const origin=voice?.from??originValue;
    const destination=voice?.to??destinationValue;
    const preferences=voice?.prefs??currentPreferences;
    const transportMode=voice?.mode??(voice?'all':selectedTransportMode);
    const wheelchair=!!preferences.wheelchair;
    e?.preventDefault();
    if(searchRef.current) return [];

    if (!origin.trim() || !destination.trim()) {
      setSearchNotice('Enter both your starting point and destination.');
      return [];
    }

    if (origin.trim() === destination.trim()) { setSearchNotice('Choose two different locations.'); return []; }
    const controller=new AbortController();searchRef.current=controller;const signal=controller.signal;
    const deadline=window.setTimeout(()=>controller.abort(),45000);
    setBusy(true);setSearched(true);
    setRoutes([]); setNearbyBusOrigin('');setShowOtherRoutes(false);
    setExpandedRouteId(null);
    setSearchNotice('');setInlineNotice('');

    try {
      const from = findLocation(origin), to = findLocation(destination);
      let items: RouteOption[] = [];
      const messages: string[] = [];
      const publicMode = transportMode === 'all' || ['bus','metro','train','bus,metro,train'].includes(transportMode);
      if (publicMode) {
        const modes = (transportMode==='all'||transportMode==='bus,metro,train' ? ['bus','metro','train'] : [transportMode]) as ('bus'|'metro'|'train')[];
        // Find each mode separately so a metro or bus match cannot suppress the other.
        const publishedMetro=modes.includes('metro')?officialMetroRoutes(from,to):[];
        if(publishedMetro.length){items.push(...publishedMetro);setRoutes(groupRoutes(rankRoutes(items)));}
        await Promise.all(modes.map(async mode=>{
          if(mode==='metro'&&publishedMetro.length) return [];
          if(signal.aborted)return [];

          const a=candidatesForMode(from,mode), b=candidatesForMode(to,mode);
          const pairs=a.flatMap((x,i)=>b.map((y,j)=>({x,y,rank:i+j}))).filter(p=>p.x.id!==p.y.id).sort((p,q)=>p.rank-q.rank).map(p=>[p.x,p.y] as const);
          const found:RouteOption[]=[];
          let failed=false;
          // Limit parallel backend calls to three per mode; preserve separate route choices.
          for(let i=0;i<pairs.length&&!signal.aborted;i+=3){
            const responses=await Promise.allSettled(pairs.slice(i,i+3).map(([x,y])=>api.scheduledJourneys(x.id,y.id,0,signal,mode)));
            for(const r of responses) {
              if(r.status==='fulfilled') found.push(...scheduledRoutes(r.value,mode)); else failed=true;
            }
          }
          // Transfer lookup uses destination-bound legs indexed by boarding stop.
          if(!signal.aborted&&!found.length && !(mode==='metro'&&publishedMetro.length)) {
            for(const [x,y] of pairs.slice(0,4)){
              if(signal.aborted)break;
              try {found.push(...scheduledRoutes(await api.scheduledJourneys(x.id,y.id,1,signal,mode),mode)); if(found.length) break;}
              catch {failed=true;}
            }
          }

          if(failed&&!found.length) messages.push(`${mode}: ${signal.aborted?'search timed out':'timetable request failed'}.`);
          if(!found.length&&!signal.aborted) {
            if(!failed) messages.push(`${mode[0].toUpperCase()+mode.slice(1)}: no matching scheduled service found in the installed data.`);
            if(from?.source==='seed'&&to?.source==='seed' && !(from.city==='Chennai'&&to.city==='Chennai'&&mode==='bus')) found.push(...demoRoutes(from,to,mode));
          }
          const preferredStops=new Map<string,string>();
          const filteredFound=found.filter(r=>{
            if(!r.legs?.length) return true;
            const service=JSON.stringify(r.legs.map(l=>[l.route_type,l.route_name]));
            const stops=JSON.stringify(r.legs.map(l=>[l.origin_stop_id,l.destination_stop_id]));
            if(!preferredStops.has(service)) preferredStops.set(service,stops);
            return preferredStops.get(service)===stops;
          });
          if(searchRef.current===controller){items.push(...filteredFound);setRoutes(groupRoutes(rankRoutes(items)));}
          return filteredFound;
        }));
        if(searchRef.current!==controller)return [];
        setRoutes(groupRoutes(rankRoutes(items)));
        if(modes.includes('bus') && !items.some(r=>r.legs?.some(l=>l.route_type==='3')) && candidatesForMode(from,'bus').length) setNearbyBusOrigin(origin);
        if(items.some(r=>r.legs?.length)) messages.unshift('Timetable results are scheduled, not live.');
        if(items.some(r=>r.metro_schedule)) messages.push('Metro frequencies are from the CMRL published timetable.');
        if(items.some(r=>r.is_demo)) messages.push('Sample estimates are shown only where a timetable match is missing.');
      }
      // Road alternatives only when requested; do not use the backend's generic transit placeholders.
      const roadMode = transportMode==='all'?'driving,taxi':transportMode;
      if(!signal.aborted && (!publicMode || (transportMode==='all' && !hasPhysicalNeeds(preferences)))) {
        if(transportMode==='walking' && from?.source==='seed' && to?.source==='seed') {
          items.push(...demoRoutes(from,to,'walking'));
        } else {
          try {
            const result=await api.routes(placeName(origin),placeName(destination),wheelchair,roadMode,signal);
            items.push(...result.results);
            if(result.results.length) messages.push('Road estimates do not verify accessibility.');
          } catch(e) { messages.push(e instanceof Error ? `Road search: ${e.message}` : 'Road search unavailable.'); }
        }
      }
      // Only display routes documenting all selected physical requirements. UI preferences never filter vehicles.
      if(searchRef.current!==controller)return [];
      if(signal.aborted)messages.push('Search time limit reached. Available results are shown; some services may not have been checked.');
      const latestPrefs=preferencesRef.current;
      const matched=items.filter(r=>matchesPreferences(r,latestPrefs));
      const grouped=groupRoutes(rankRoutes(matched));
      const filtered=items.length-matched.length;
      const reopened=voice?.savedTitle ? grouped.find(r=>r.title===voice.savedTitle) : undefined;
      if(reopened)setExpandedRouteId(reopened.id);
      if(voice?.savedTitle&&!reopened)messages.push('The saved service was not found among matching refreshed results. Other available options may differ from your saved service.');
      const message=messages.join(' ');
      const voiceMessage=[message,...(filtered?['Some services do not document every selected facility.']:[]),...(matched.length?[]:['No matching service found.'])].join(' ');
      setRoutes(groupRoutes(rankRoutes(items)));setSearchNotice(message);
      notify(grouped.length?`Route search completed: ${grouped.length} matching option(s).`:signal.aborted?'Route search reached its time limit. Check available options on the journey page.':items.length?'Route search completed. Available services do not document all selected facilities.':'Route search completed: no timetable match in the available data.');
      if(!voice?.silent && (latestPrefs.voiceGuidance || (voice && !voice.mode))){cancelSpeech();void speakText(grouped.length?`${grouped.length} matching route options. ${grouped.slice(0,3).map((r,i)=>`Option ${i+1}. ${routeSpeech(r,latestPrefs)}`).join(' ')}`:voiceMessage);}
      return grouped;
    } catch (e) {
      if(searchRef.current!==controller)return [];
      const msg=e instanceof Error ? e.message : 'Could not search routes.';setSearchNotice(msg);notify('Route search failed. See the journey page.');if(preferences.voiceGuidance&&!voice?.silent)void speakText(msg);
      return [];
    } finally {
      clearTimeout(deadline);
      if(searchRef.current===controller){searchRef.current=null;setBusy(false);}
    }
  }

  // Older saved records store place names rather than directional stop IDs.
  // Reopen only unambiguous matches; never silently pick a different stop.
  function restoreLocation(value:string){
    if(findLocation(value))return {value, matched:true};
    const normal=(v:string)=>v.trim().toLowerCase().replace(/\s+/g,' ');
    const matches=locationOptions.filter(s=>(s.source==='seed'||s.served)&&[s.name,`${s.name}, ${s.city}`].some(n=>normal(n)===normal(value)));
    return matches.length===1?{value:matches[0].label,matched:true}:{value,matched:false};
  }
  function viewSavedJourney(trip:Trip){
    if(busy)return;
    const from=restoreLocation(trip.origin),to=restoreLocation(trip.destination);
    const mode=({bus:'bus',metro:'metro',train:'train',cab:'driving,taxi',walk:'walking',mixed:'bus,metro,train'} as Record<string,string>)[trip.mode]??'all';
    setOrigin(from.value);setDestination(to.value);setTransportMode(mode);
    setRoutes([]);setSearched(false);setExpandedRouteId(null);setNearbyBusOrigin('');setShowOtherRoutes(false);setSearchNotice('');setInlineNotice('');setActiveTab('journey');
    if((from.matched&&to.matched)||mode==='driving,taxi'){
      void searchRoutes(undefined,{from:from.value,to:to.value,prefs:preferencesRef.current,mode,savedTitle:trip.route_title??undefined});
    }else{
      const message='Saved locations loaded. Choose the exact stop from the dropdown where needed, then find accessible routes. Older saved records may not identify a unique directional stop.';
      setSearchNotice(message);if(preferences.voiceGuidance)void speakText(message);
    }
    window.requestAnimationFrame(()=>{document.getElementById('origin')?.focus();});
  }

  // Saving and booking need an account. Remember what the user was doing, so it can be
  // reopened after the Google sign-in redirect brings them back.
  function requireSignIn(action:'save'|'book', route?:RouteOption, from=origin, to=destination){
    const text=action==='book'?'Sign in with Google to book seats.':'Sign in with Google to save journeys.';
    try{sessionStorage.setItem('accessgo.afterSignIn',JSON.stringify({action,from,to,mode:transportMode,routeTitle:route?.title??null,at:Date.now()}));}catch{}
    setAuthReason(text);setAuthError('');setGoogleBusy(false);setAuthOpen(true);
    if(preferences.voiceGuidance)void speakText(`${text} Press Enter on Continue with Google.`);
  }
  async function saveRoute(route: RouteOption) {
    if(!userId){requireSignIn('save',route);return;}
    if(saveLock.current||tripEditLock.current)return;
    saveLock.current=true;setSavingTrip(true);setTripError('');setTripMessage('');
    const owner=userId;
    const m=route.mode.toLowerCase();
    const mode=m.includes('metro')?'metro':m.includes('bus')?'bus':m.includes('cab')||m.includes('taxi')?'cab':m.includes('walk')?'walk':m.includes('train')?'train':'mixed';
    const saved:Trip={id:crypto.randomUUID(),origin:placeName(origin),destination:placeName(destination),mode,route_title:route.title,accessibility_needs:Object.entries(preferences).filter(([,enabled])=>enabled).map(([id])=>id),created_at:new Date().toISOString()};
    const controller=new AbortController();const timer=window.setTimeout(()=>controller.abort(),15000);
    try {
      if(!owner)throw new Error('Please sign in to save journeys.');
      const row=await insertSavedTrip(owner,saved,controller.signal);
      if(userRef.current!==owner)return;
      setCloudOwner(owner);setCloudTrips(old=>[row,...old.filter(t=>t.id!==row.id)]);
      const msg='Journey saved to your account.';
      setTripMessage(msg);notify(msg);setActiveTab('saved');
      if(preferences.voiceGuidance)void speakText(msg);
    }catch(e){
      if(userRef.current!==owner)return;
      const msg=controller.signal.aborted?'Save timed out. Refresh Saved journeys before trying again.':`Could not save journey: ${e instanceof Error?e.message:String(e)}`;
      setTripError(msg);notify(msg);if(preferences.voiceGuidance)void speakText(msg);
    }finally{clearTimeout(timer);saveLock.current=false;setSavingTrip(false);}
  }

  async function manageSavedJourney(trip:Trip,action:'delete'|'clearPreferences') {
    if(tripEditLock.current||saveLock.current||tripLoading)return;
    const removing=action==='delete';
    const prompt=removing?`Remove saved journey from ${trip.origin} to ${trip.destination}? This cannot be undone.`:'Clear the preferences recorded for this journey? Your current accessibility settings will not change.';
    if(!window.confirm(prompt))return;
    const owner=userId;
    tripEditLock.current=true;setEditingTrip(trip.id);setTripError('');setTripMessage('');
    const controller=new AbortController();const timer=window.setTimeout(()=>controller.abort(),15000);
    const update=(rows:Trip[])=>removing?rows.filter(t=>t.id!==trip.id):rows.map(t=>t.id===trip.id?{...t,accessibility_needs:[]}:t);
    try{
      if(owner){
        if(removing)await deleteSavedTrip(owner,trip.id,controller.signal);
        else await clearSavedTripPreferences(owner,trip.id,controller.signal);
        if(userRef.current!==owner)return;
        setCloudTrips(update);
      }else{
        const next=update(guestTrips);
        localStorage.setItem('accessgo.savedTrips',JSON.stringify(next));setGuestTrips(next);
      }
      if(userRef.current!==owner)return;
      const message=removing?'Saved journey removed.':'Recorded preferences cleared for this journey.';
      setTripMessage(message);notify(message);if(preferences.voiceGuidance)void speakText(message);
    }catch(e){
      if(userRef.current!==owner)return;
      const message=controller.signal.aborted?'Request timed out. Refresh saved journeys to check whether the change was saved.':`Could not ${removing?'remove journey':'clear preferences'}: ${e instanceof Error?e.message:String(e)}`;
      setTripError(message);if(preferences.voiceGuidance)void speakText(message);
    }finally{clearTimeout(timer);tripEditLock.current=false;setEditingTrip(null);}
  }

  async function signInWithGoogle() {
    if(googleBusy)return;
    setAuthError('');
    if (!supabase) { setAuthError('Configure the Supabase URL and public key in frontend/.env first.'); return; }
    setGoogleBusy(true);
    try {
      try{sessionStorage.setItem('accessgo.googlePending','1');}catch{}
      const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}/` } });
      if (error) throw error;
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Google sign-in could not start.');
      setGoogleBusy(false);try{sessionStorage.removeItem('accessgo.googlePending');}catch{}
    }
  }

  async function signOut() {
    const { error } = await supabase?.auth.signOut() ?? { error: null };
    setNotice(error ? error.message : 'Signed out. Your device-saved journeys remain available here.');
  }

  return (
    <div className={highContrast ? 'app high-contrast' : 'app'}>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>

      <header className="topbar">
        <a className="brand" href="#" onClick={()=>setActiveTab('journey')} aria-label="AccessGo home">
          <span className="brand-mark">
            <Navigation size={22} />
          </span>
          <span>
            Access<span className="brand-accent">Go</span>
            <small>MOVE FREELY</small>
          </span>
        </a>

        <nav className="desktop-nav" aria-label="Main navigation">
          <button
            className={activeTab === 'journey' ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveTab('journey')}
          >
            Plan a journey
          </button>
          <button
            className={activeTab === 'saved' ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveTab('saved')}
          >
            Saved journeys
          </button>
          <button
            className={activeTab === 'bookings' ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveTab('bookings')}
          >
            My bookings{upcomingBookings.length ? <span className="nav-count" aria-label={`, ${upcomingBookings.length} upcoming`}>{upcomingBookings.length}</span> : null}
          </button>
          <button
            className={
              activeTab === 'accessibility' ? 'nav-item active' : 'nav-item'
            }
            onClick={() => setActiveTab('accessibility')}
          >
            Accessibility
          </button>
        </nav>

        <div className="header-actions">
          <div className="notification-anchor">
            <button ref={bellRef} className="icon-button notification-bell" type="button" aria-label={`Notifications, ${unread} unread`} aria-expanded={notificationsOpen} aria-controls="notification-panel" onClick={()=>setNotificationsOpen(v=>!v)}>
              <Bell size={19}/>{unread>0&&<span className="notification-count" aria-hidden="true">{unread>99?'99+':unread}</span>}
            </button>
            {notificationsOpen&&<div ref={panelRef} id="notification-panel" className="notification-panel" role="region" aria-label="Notifications">
              <div className="notification-heading"><strong>Notifications</strong><button type="button" className="icon-button" aria-label="Close notifications" onClick={()=>{setNotificationsOpen(false);bellRef.current?.focus();}}><X size={16}/></button></div>
              <p className="notification-subtitle">App updates on this device. Live transport alerts are not connected.</p>
              <div className="notification-actions"><button type="button" className="secondary-button" disabled={!unread} onClick={()=>setNotifications(old=>old.map(n=>({...n,read:true})))}>Mark all read</button><button type="button" className="secondary-button" disabled={!notifications.length} onClick={()=>setNotifications([])}>Clear all</button></div>
              {notifications.length? <ul className="notification-list">{notifications.map(n=><li key={n.id} className={n.read?'':'unread'}><p>{n.text}</p><small>{scheduleTime(n.time)} IST</small>{!n.read&&<button type="button" className="text-link" onClick={()=>setNotifications(old=>old.map(item=>item.id===n.id?{...item,read:true}:item))}>Mark read</button>}</li>)}</ul>:<p role="status">No notifications yet.</p>}
            </div>}
          </div>

          {session ? (
            <button className="account-button" onClick={signOut}>
              <LogOut size={16} /> Sign out
            </button>
          ) : (
            <button className="account-button" onClick={() => { setAuthReason(''); setAuthError(''); setGoogleBusy(false); setAuthOpen(true); }}>
              <LogIn size={16} /> Sign in
            </button>
          )}
        </div>
      </header>

      <main id="main" className="main-shell">
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="status-dot" /> ACCESSIBLE MOBILITY, REIMAGINED
            </div>
            <h1>
              Your journey.
              <br />
              <em>Your way.</em>
            </h1>
            <p>
              Plan a journey that puts your comfort, confidence, and
              independence first.
            </p>
            <div className="hero-points">
              <span><Check size={15} /> Access-first routes</span>
              <span><Check size={15} /> Clear journey steps</span>
            </div>
          </div>

          <div className="hero-art" aria-hidden="true">
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="art-sun" />
            <div className="art-person">
              <div className="person-head" />
              <div className="person-body" />
              <div className="person-wheel" />
            </div>
            <div className="floating-card">
              <span className="mini-icon">
                <AccessibilityIcon size={18} />
              </span>
              <span>
                <b>Access comes first</b>
                <small>Designed around you</small>
              </span>
              <Check className="floating-check" size={18} />
            </div>
            <div className="art-leaf leaf-one" />
            <div className="art-leaf leaf-two" />
          </div>
        </section>

        <div className="content-grid streamlined-planner">
          <section className="primary-column">
            {activeTab === 'journey' && (
              <>
                <div className="section-heading">
                  <div>
                    <span className="eyebrow muted">LET'S GET YOU THERE</span>
                    <h2>Plan your journey</h2>
                  </div>
                  <span className="round-icon"><MapPin size={20} /></span>
                </div>

                <form className="journey-card" onSubmit={searchRoutes}>
                  <VoiceJourney hotkey signedIn={!!userId} onRequireSignIn={(route,from,to)=>requireSignIn('book',route,from,to)} preferences={preferences} disabled={busy} routeDetails={routeSpeech} onBook={voiceBook} onSearch={async(from,to,prefs,mode)=>{setOrigin(from);setDestination(to);preferencesRef.current=prefs;setPreferences(prefs);setTransportMode(mode);const found=await searchRoutes(undefined,{from,to,prefs,mode,silent:true});if(found[0])setExpandedRouteId(found[0].id);return found;}}/>
                  <div className="field-stack">
                    <label htmlFor="origin">Starting point</label>
                    <div className="input-wrap">
                      <span className="pin origin-pin" />
                      <LocationDropdown id="origin" value={origin} onChange={value => { setOrigin(value); setSearched(false); setRoutes([]); setNearbyBusOrigin('');setSearchNotice('');setShowOtherRoutes(false); }} placeholder="Where are you now?" disabled={busy} />
                      <button
                        type="button"
                        className="swap-button"
                        aria-label="Swap origin and destination"
                        disabled={busy}
                        onClick={() => {
                          setOrigin(destination);
                          setDestination(origin);
                          setSearched(false);setRoutes([]);setNearbyBusOrigin('');setSearchNotice('');setShowOtherRoutes(false);
                        }}
                      >
                        <ArrowDownUp size={17} />
                      </button>
                    </div>
                  </div>

                  <div className="route-connector">
                    <span /><span /><span />
                  </div>

                  <div className="field-stack">
                    <label htmlFor="destination">Where to?</label>
                    <div className="input-wrap">
                      <span className="pin destination-pin" />
                      <LocationDropdown id="destination" value={destination} onChange={value => { setDestination(value); setSearched(false); setRoutes([]); setNearbyBusOrigin('');setSearchNotice('');setShowOtherRoutes(false); }} placeholder="Enter destination" disabled={busy} />
                    </div>
                  </div>

                  <div className="field-stack transport-field">
                    <label htmlFor="transport-mode">Transport modes</label>
                    <select id="transport-mode" value={transportMode} disabled={busy} onChange={(e) => {setTransportMode(e.target.value); setSearched(false); setRoutes([]); setNearbyBusOrigin('');setSearchNotice('');setShowOtherRoutes(false);}}>
                      <option value="all">All available modes</option>
                      <option value="bus,metro,train">Bus, metro and train</option>
                      <option value="bus">Bus only</option>
                      <option value="metro">Metro only</option>
                      <option value="train">Train only</option>
                      <option value="driving,taxi">Taxi / road estimate</option>
                      <option value="walking">Walking (illustrative)</option>
                      <option value="cycling">Cycling (illustrative)</option>
                    </select>
                    <small className="field-help">Select your locations and transport mode.</small>
                  </div>

                  <button className="primary-button" type="submit" disabled={busy}>
                    {busy ? 'Finding routes…' : 'Find accessible routes'}
                    <ArrowRight size={18} />
                  </button>
                </form>

                <div className="trust-strip">
                  <ShieldCheck size={18} />
                  <span>
                    Selected physical requirements: {physicalPreferences.filter(p=>preferences[p.id]).map(p=>p.label).join(', ') || 'None'}. <button type="button" className="secondary-button" onClick={()=>setActiveTab('accessibility')}>Change preferences</button>
                  </span>
                </div>

                {busy && <button className="secondary-button" type="button" onClick={cancelSearch}>Cancel route search</button>}
                {searchNotice && <div className="notice" role="status"><span>{searchNotice}</span><button aria-label="Dismiss search message" onClick={()=>setSearchNotice('')}><X size={16}/></button></div>}
                {notice && <div className="notice" role="status"><span>{notice}</span><button aria-label="Dismiss message" onClick={()=>setInlineNotice('')}><X size={16}/></button></div>}
                <section className="routes-section" aria-live="polite">
                  <div className="section-heading compact">
                    <div>
                      <span className="eyebrow muted">YOUR OPTIONS</span>
                      <h2>
                        {matchedRoutes.length ? 'Suggested routes' : showOtherRoutes&&otherRoutes.length ? 'Unverified alternatives' : busy ? 'Searching for routes…' : searched ? 'No confirmed matching routes' : 'Ready when you are'}
                      </h2>
                    </div>
                    {routes.length > 0 && (
                      <span className="result-count">
                        {routes.length} {routes.length===1?'option':'options'}
                      </span>
                    )}
                  </div>
                  {otherRoutes.length>0 && <div className="notice" role="status"><span>{otherRoutes.length} other service option(s) lack documentation for one or more selected facilities. They are not verified accessible.</span><button type="button" className="secondary-button" style={{border:'1px solid #719681',padding:'8px'}} onClick={()=>setShowOtherRoutes(v=>!v)}>{showOtherRoutes?'Hide unverified alternatives':'View unverified alternatives'}</button></div>}
                  {nearbyBusOrigin && nearbyBusOrigin===origin && !busy && <div className="journey-card" style={{marginBottom:12}}><NearbyBusDepartures key={nearbyBusOrigin} origin={nearbyBusOrigin} requiresAccessibility={hasPhysicalNeeds(preferences)}/></div>}

                  {!routes.length ? (
                    <div className="empty-state">
                      <div className="empty-illustration">
                        <Navigation size={27} />
                      </div>
                      <b>{busy?'Searching timetable data…':searched?(searchNotice.includes('time limit')?'Search incomplete':'No matching services found'):'A more thoughtful way to travel'}</b>
                      <p>
                        {busy?'You can cancel this search or edit your preferences.':searched?(allRoutes.length&&hasPhysicalNeeds(preferences)?`${allRoutes.length} service options do not document every selected physical facility. They are not confirmed accessible.`:searchNotice.includes('time limit')?'The timetable search did not finish. Try another stop or retry the search.':'No matching service returned from the available data. Try another mode or stop; an incomplete timetable does not mean there is no service.'):'Enter your destination to explore route options tailored to your needs.'}
                      </p>
                    </div>
                  ) : (
                    <div className="route-list">
                      {routes.map((route) => (
                        <article className="route-card" key={route.id}>
                          <div className="route-icon">
                            {route.mode.toLowerCase().includes('metro') ? (
                              <TrainFront size={21} />
                            ) : route.mode.toLowerCase().includes('bus') ? (
                              <BusFront size={21} />
                            ) : (
                              <Navigation size={21} />
                            )}
                          </div>
                          <div className="route-info">
                            <div className="route-title-line">
                              <h3>{route.title}</h3>
                              {!matchesPreferences(route,preferences)&&<span className="demo-note" style={{color:'#805515'}}>Accessibility requirements not verified</span>}
                              {selectedFacilities(route,preferences).length>0 && (
                                <span className="access-badge">
                                  <AccessibilityIcon size={13} /> Selected facilities listed
                                </span>
                              )}
                            </div>
                            <p>{route.mode}{route.distance_km != null ? ` · ${route.distance_km} km` : ''}</p>
                            <div className="route-meta">
                              {route.duration_minutes!=null && <span><Clock3 size={14} />{route.duration_minutes} min</span>}
                              {route.metro_schedule && <span><Clock3 size={14}/> Frequency available</span>}
                              {route.transfers != null && <span>{route.transfers === 0 ? 'Direct' : `${route.transfers} transfer${route.transfers === 1 ? '' : 's'}`}</span>}
                              {route.legs?.length ? <span>{scheduleTime(route.legs[0].scheduled_departure)} IST</span> : null}
                            </div>
                            <small className="demo-note">{route.is_demo ? 'Illustrative estimate' : route.legs?.length ? 'Scheduled · not live' : route.metro_schedule ? 'Operator-published frequency' : 'Road estimate'}</small>
                            {route.legs?.length && route.departures.length > 1 ? <p><small>{route.departures.length} timetable options</small></p> : null}
                          </div>
                          <button
                            className="save-button"
                            type="button"
                            onClick={() => setExpandedRouteId((current) => current === route.id ? null : route.id)}
                            aria-label={`${expandedRouteId === route.id ? 'Hide' : 'View'} details for ${route.title}`}
                            aria-expanded={expandedRouteId === route.id}
                            title={expandedRouteId === route.id ? 'Hide route details' : 'View route details'}
                          >
                            <ChevronRight size={19} style={{ transform: expandedRouteId === route.id ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform 160ms ease' }} />
                          </button>
                          {expandedRouteId === route.id && (
                            <div className="route-expanded" style={{ flexBasis: '100%', width: '100%', marginTop: 12, padding: '14px 16px', borderTop: '1px solid #e2e8e4', background: '#f8fbf9', borderRadius: 12 }}>
                              <h4 style={{ margin: '0 0 8px' }}>Route details</h4>
                              <p style={{ margin: '4px 0' }}><strong>From:</strong> {placeName(origin)}</p>
                              <p style={{ margin: '4px 0' }}><strong>To:</strong> {placeName(destination)}</p>
                              <p style={{ margin: '4px 0' }}><strong>Mode:</strong> {route.mode}</p>
                              {route.duration_minutes!=null && <p style={{margin:'4px 0'}}><strong>Travel time:</strong> {route.duration_minutes} minutes{route.distance_km != null ? ` · ${route.distance_km} km` : ''}</p>}
                              
                              {route.legs?.length ? <div style={{margin:'12px 0'}}>
                                <h4>Timetable options (IST)</h4>
                                {route.departures.map((option, index) => <div key={index} style={{padding:'8px 0',borderTop:'1px solid #e2e8e4'}}>
                                  <strong>{option.duration_minutes} min · {option.transfers === 0 ? 'Direct' : `${option.transfers} transfer${option.transfers === 1 ? '' : 's'}`}</strong>
                                  {option.legs?.map((leg, legIndex) => <div key={legIndex} style={{marginTop:6}}>
                                    <b>{leg.route_name || option.mode}</b>: {leg.origin_stop_name} ({scheduleTime(leg.scheduled_departure)}) → {leg.destination_stop_name} ({scheduleTime(leg.scheduled_arrival)})
                                  </div>)}
                                </div>)}
                                {route.transfers ? <small>Transfer walking connections and accessibility are not verified.</small> : null}
                                <p><small>Published times, not live. Check boarding and alighting stops; access to nearby stops is not verified.</small></p>
                              </div> : !route.metro_schedule ? <p><small>{route.is_demo ? 'Illustrative estimate, not a confirmed transport service.' : 'Road-network estimate, not live traffic.'}</small></p> : null}
                              <RouteFacilities route={route} preferences={preferences}/>
                              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
                                {isBookable(route) && <button type="button" className="primary-button inline book-button" onClick={() => userId ? setBookingRoute(route) : requireSignIn('book', route)}><Ticket size={17}/> {userId ? 'Book seats' : 'Sign in to book seats'}</button>}
                                <button type="button" className={isBookable(route)?'secondary-button':'primary-button'} disabled={savingTrip} onClick={() => saveRoute(route)}>{savingTrip?'Saving…':userId?'Save this journey':'Sign in to save'}</button>
                                {tripError && <p role="alert" style={{flexBasis:'100%'}}>{tripError}</p>}
                                {preferences.voiceGuidance && <button type="button" className="secondary-button" onClick={() => speakRoute(route)}>Read route aloud <Volume2 size={16} /></button>}
                                <a className="secondary-button" href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(placeName(origin))}&destination=${encodeURIComponent(placeName(destination))}&travelmode=${route.mode.toLowerCase().includes('taxi')||route.mode.toLowerCase().includes('road')?'driving':route.mode.toLowerCase()==='walk'?'walking':route.mode.toLowerCase().includes('cycl')?'bicycling':'transit'}`} target="_blank" rel="noreferrer">Open in Google Maps ↗</a>
                              </div>
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}

            {activeTab === 'saved' && (
              <section>
                <div className="section-heading">
                  <div>
                    <span className="eyebrow muted">YOUR SHORTLIST</span>
                    <h2>Saved journeys</h2>
                  </div>
                </div>

                {!session ? (
                  <div className="empty-state">
                    <div className="empty-illustration"><LogIn size={25} /></div>
                    <b>Sign in to see your saved journeys</b>
                    <p>Saved journeys are kept in your account so they are available on any device.</p>
                    <button type="button" className="primary-button inline" style={{margin:'14px auto 0'}} onClick={()=>{setAuthReason('Sign in with Google to see and save journeys.');setAuthError('');setGoogleBusy(false);setAuthOpen(true);}}><LogIn size={16}/> Sign in with Google</button>
                  </div>
                ) : <>
                <button type="button" className="secondary-button" disabled={tripLoading||savingTrip||!!editingTrip} onClick={()=>setTripRefresh(n=>n+1)}>Refresh saved journeys</button>
                {guestTrips.length>0 && <div className="notice" role="status"><span>{guestTrips.length} journey{guestTrips.length===1?' was':'s were'} saved on this device before sign-in was required.</span><button type="button" className="secondary-button" disabled={importingGuest} onClick={()=>void importGuestTrips()}>{importingGuest?'Moving…':'Move to my account'}</button></div>}
                {tripMessage && <p role="status">{tripMessage}</p>}
                {tripError && <p role="alert">{tripError}</p>}
                {tripLoading ? <p role="status">Loading saved journeys…</p> : trips.length === 0 && !tripError ? (
                  <div className="empty-state">
                    <b>No saved journeys yet</b>
                    <p>Search for a route and choose “Save this journey” to keep it for next time.</p>
                  </div>
                ) : (
                  <div className="route-list">
                    {trips.map((trip) => (
                      <article className="route-card" key={trip.id}>
                        <div className="route-icon"><Navigation size={20} /></div>
                        <div className="route-info">
                          <h3>{trip.route_title || trip.destination}</h3>
                          <p>{trip.origin} → {trip.destination}</p>
                          <small>
                            {trip.mode} · Saved{' '}
                            {new Date(trip.created_at).toLocaleDateString('en-IN')}
                          </small>
                          <details style={{marginTop:10}}>
                            <summary>Saved journey information</summary>
                            <p style={{marginTop:8}}><strong>Saved preferences:</strong> {ACCESSIBILITY_OPTIONS.filter(p=>trip.accessibility_needs?.includes(p.id)).map(p=>p.label).join(', ') || 'None recorded'}</p>
                            <p>Saved service name only. Timings, fares and accessibility are checked again when you view current routes, using your current preferences.</p>
                          </details>
                          <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:12}}>
                            <button type="button" className="secondary-button" disabled={busy} onClick={()=>viewSavedJourney(trip)} aria-label={`View journey ${trip.origin} to ${trip.destination}`}>View journey <ArrowRight size={16}/></button>
                            <button type="button" className="secondary-button" disabled={savingTrip||!!editingTrip||tripLoading} onClick={()=>void manageSavedJourney(trip,'delete')} aria-label={`Remove saved journey ${trip.origin} to ${trip.destination}`}><Trash2 size={16}/> {editingTrip===trip.id?'Updating…':'Remove journey'}</button>
                            {!!trip.accessibility_needs?.length && <button type="button" className="secondary-button" disabled={savingTrip||!!editingTrip||tripLoading} onClick={()=>void manageSavedJourney(trip,'clearPreferences')}>Clear saved preferences</button>}
                            {preferences.voiceGuidance && <button type="button" className="secondary-button" onClick={()=>void speakText(`Saved journey. ${trip.route_title??trip.mode}. From ${trip.origin} to ${trip.destination}. Use View journey to check current routes.`)}>Read aloud <Volume2 size={16}/></button>}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
                </>}
              </section>
            )}

            {activeTab === 'bookings' && (
              <section className="bookings-section">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow muted">YOUR TICKETS</span>
                    <h2>My bookings</h2>
                  </div>
                  <span className="round-icon"><Ticket size={20} /></span>
                </div>
                {!session ? (
                  <div className="empty-state">
                    <div className="empty-illustration"><LogIn size={25} /></div>
                    <b>Sign in to book seats and see your tickets</b>
                    <p>Bookings are kept in your account so your tickets are available on any device. No payment is taken in this prototype.</p>
                    <button type="button" className="primary-button inline" style={{margin:'14px auto 0'}} onClick={()=>{setAuthReason('Sign in with Google to book seats and see your tickets.');setAuthError('');setGoogleBusy(false);setAuthOpen(true);}}><LogIn size={16}/> Sign in with Google</button>
                  </div>
                ) : <>
                <p className="profile-intro">Bookings are saved to your account. No payment is taken in this prototype.</p>
                <div className="profile-actions"><button type="button" className="secondary-button" disabled={bookingsLoading} onClick={()=>setBookingsRefresh(n=>n+1)}>Refresh bookings</button></div>
                {bookingsError && <p role="alert" className="notice">{bookingsError}</p>}
                {bookingsLoading && !visibleBookings.length ? <p role="status">Loading bookings…</p> : !visibleBookings.length ? (
                  <div className="empty-state">
                    <div className="empty-illustration"><Ticket size={27} /></div>
                    <b>No bookings yet</b>
                    <p>Find a bus, metro or train route, open its details and choose “Book seats”. You can also book by voice: press Alt+V on the journey page.</p>
                    <button type="button" className="secondary-button" style={{marginTop:12}} onClick={()=>setActiveTab('journey')}>Plan a journey</button>
                  </div>
                ) : (
                  <>
                    <h3 className="bookings-subhead">Upcoming ({upcomingBookings.length})</h3>
                    {!upcomingBookings.length && <p className="profile-intro">No upcoming trips.</p>}
                    <div className="route-list">
                      {upcomingBookings.map(b => (
                        <article className="booking-item" key={b.id}>
                          <TicketCard booking={b} />
                          <div className="profile-actions">
                            <button type="button" className="secondary-button" onClick={()=>{cancelSpeech();void speakText(`${bookingSpeech(b)} Reference ${spell(b.reference)}.`);}}>Read aloud <Volume2 size={16}/></button>
                            <button type="button" className="secondary-button danger" disabled={!!cancellingId} onClick={()=>void cancelBookingById(b)}><X size={16}/> {cancellingId===b.id?'Cancelling…':'Cancel booking'}</button>
                          </div>
                        </article>
                      ))}
                    </div>
                    {pastBookings.length>0 && <details className="past-bookings">
                      <summary>Past and cancelled ({pastBookings.length})</summary>
                      <div className="route-list">
                        {pastBookings.map(b => (
                          <article className="route-card" key={b.id}>
                            <div className="route-icon"><Ticket size={19}/></div>
                            <div className="route-info">
                              <h3>{b.route_title}</h3>
                              <p>{b.origin} → {b.destination}</p>
                              <small>{b.status==='cancelled'?'Cancelled':'Travelled'} · {formatDeparture(b.departure_at)} · Ref {b.reference}</small>
                              <div><button type="button" className="text-link" aria-expanded={openTicketId===b.id} onClick={()=>setOpenTicketId(id=>id===b.id?null:b.id)}>{openTicketId===b.id?'Hide ticket':'Show ticket'}</button></div>
                              {openTicketId===b.id && <TicketCard booking={b}/>}
                            </div>
                          </article>
                        ))}
                      </div>
                    </details>}
                  </>
                )}
                </>}
              </section>
            )}

            {activeTab === 'accessibility' && (
              <section className="inclusive-profile">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow muted">MAKE IT YOURS</span>
                    <h2>Accessibility preferences</h2>
                    <p className="profile-intro">Choose the settings you need. Preferences are saved in this browser.</p>
                  </div>
                  <span className="round-icon"><Accessibility size={20} /></span>
                </div>
                <div className="speech-rate">
                  <label htmlFor="speech-rate">Speech speed</label>
                  <select id="speech-rate" value={speechRate} onChange={e=>{const v=Number(e.target.value);setSpeechRate(v);setRate(v);cancelSpeech();void speakText(`Speech speed ${e.target.selectedOptions[0].text}.`);}}>
                    {[[0.8,'Slower'],[1,'Normal'],[1.2,'Faster'],[1.45,'Fast'],[1.7,'Very fast']].map(([v,l])=><option key={v} value={v}>{l}</option>)}
                  </select>
                  <small>Used for all spoken prompts and route details. Experienced screen-reader users often prefer faster speech.</small>
                  {voices.length>0 && <>
                    <label htmlFor="speech-voice">Voice</label>
                    <select id="speech-voice" value={voiceName} onChange={e=>{setVoiceName(e.target.value);setVoice(e.target.value);cancelSpeech();void speakText('This is the voice AccessGo will use.');}}>
                      <option value="">Automatic (fastest voice on this device)</option>
                      {voices.map(v=><option key={v.name} value={v.name}>{v.name} ({v.lang}){v.local?'':' · online, slower to start'}</option>)}
                    </select>
                    <small>Voices on this device start speaking immediately. Online voices sound more natural but pause briefly before each sentence.</small>
                  </>}
                </div>
                <VoiceJourney preferencesOnly preferences={preferences} onPreferences={next=>{setPreferences(next);setExpandedRouteId(null);setShowOtherRoutes(false);setNotice('Accessibility preferences saved.');}}/>
                <div className="profile-actions">
                  <button type="button" className="secondary-button" onClick={() => {setPreferences({...DEFAULT_PREFERENCES});setExpandedRouteId(null);setShowOtherRoutes(false);}}>Restore recommended defaults</button>
                  <button type="button" className="secondary-button" onClick={() => { setPreferences(Object.fromEntries(ACCESSIBILITY_OPTIONS.map(({id}) => [id, false]))); setExpandedRouteId(null);setShowOtherRoutes(false);setNotice('Accessibility preferences cleared.'); }}>Clear all</button>
                </div>
                <section className="profile-group" aria-label="Essential accessibility settings">
                  <div className="profile-options">
                    {ACCESSIBILITY_OPTIONS.map(item => <label className="profile-option" key={item.id}>
                      <input type="checkbox" checked={!!preferences[item.id]} onChange={e => togglePreference(item.id, e.target.checked)} />
                      <span className="profile-option-copy"><strong>{item.label}</strong><small>{item.description}</small></span>
                    </label>)}
                  </div>
                </section>
                <div className="profile-info" role="note"><ShieldCheck size={19} /><div><strong>Accessibility note</strong><p>Routes must document all selected physical facilities. High contrast, large text and voice guidance affect only this app. Published facility information is not a live equipment status check.</p></div></div>
                <div className="profile-actions">
                  <button type="button" className="primary-button" onClick={() => { setActiveTab('journey'); setNotice('Preferences saved. Existing results are filtered immediately; search again to refresh timetable results.'); }}>Save preferences and plan a journey <ArrowRight size={17} /></button>
                  {preferences.voiceGuidance && <button type="button" className="secondary-button" onClick={() => { if (!('speechSynthesis' in window)) { setNotice('Voice guidance is not supported by this browser.'); return; } cancelSpeech(); void speakText('AccessGo voice guidance is enabled. Your accessibility preferences are saved on this device.'); }}>Test voice guidance <Volume2 size={16} /></button>}
                </div>
              </section>
            )}

          </section>

          <aside className="side-column">
            {upcomingBookings[0] && activeTab!=='bookings' && (
              <div className="next-trip" role="region" aria-label="Your next booked trip">
                <Ticket size={18} aria-hidden="true"/>
                <span>
                  <b>Next trip · {formatDeparture(upcomingBookings[0].departure_at)}</b>
                  <small>{upcomingBookings[0].route_title} · {upcomingBookings[0].origin} → {upcomingBookings[0].destination} · Ref {upcomingBookings[0].reference}</small>
                </span>
                <button type="button" className="secondary-button" onClick={()=>setActiveTab('bookings')}>View ticket</button>
              </div>
            )}
            <div className="privacy-note">
              <ShieldCheck size={17} />
              <span>
                <b>Your needs. Your control.</b>
                <small>
                  Route planning, voice and accessibility tools work without sign-in. Sign in with Google to save journeys and book seats.
                </small>
              </span>
            </div>
          </aside>
        </div>

        <footer>
          <span>© 2026 AccessGo</span>
          <span>
            Designed for more accessible journeys{' '}
            <span className="footer-heart">♥</span>
          </span>
          <span className="demo-footer">Prototype · Chennai GTFS + Tamil Nadu demo data</span>
        </footer>
      </main>

      {bookingRoute && (
        <BookingDialog
          route={bookingRoute}
          origin={placeName(origin)}
          destination={placeName(destination)}
          preferences={preferences}
          userId={userId}
          onClose={()=>setBookingRoute(null)}
          onBooked={b=>{addBooking(b);setOpenTicketId(b.id);}}
          onViewBookings={()=>{setBookingRoute(null);setActiveTab('bookings');}}
        />
      )}

      {authOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if(e.target===e.currentTarget)setAuthOpen(false);
          }}
        >
          <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <button className="modal-close" onClick={() => setAuthOpen(false)} aria-label="Close sign-in dialog">
              <X size={19} />
            </button>
            <span className="brand-mark modal-mark"><Navigation size={22} /></span>
            <h2 id="auth-title">Sign in to AccessGo</h2>
            <p>{authReason || 'Use your Google account to save journeys and book seats.'} Route planning works without signing in.</p>
            <button className="google-signin" type="button" onClick={signInWithGoogle} disabled={googleBusy} autoFocus>
              <svg aria-hidden="true" width="19" height="19" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6C44.4 38 46.98 31.82 46.98 24.55z"/><path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a24 24 0 0 0 0 21.56l7.98-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.75-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
              {googleBusy ? 'Opening Google…' : 'Continue with Google'}
            </button>
            {authError && <p className="auth-error" role="alert">{authError}</p>}
            {!supabaseConfigured && (
              <small className="config-warning">Supabase env vars are missing. Configure frontend/.env to enable authentication.</small>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
