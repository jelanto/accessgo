import { supabase } from './supabase';
import type { ScheduledResponse, Leg, MapSegment } from './transitData';
import type { MetroSchedule } from './officialMetro';

const baseUrl = import.meta.env.DEV ? '' : ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:8000'); // dev: same-origin via the Vite proxy

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if(init.body!=null) headers.set('Content-Type', 'application/json');

  // Forward the current Supabase access token to protected ASP.NET Core endpoints.
  // The backend validates this token with Supabase Auth before accessing user data.
  if (supabase && !path.startsWith('/api/transit/') && !path.startsWith('/api/routes?')) {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error(`Could not read sign-in session: ${error.message}`);
    const accessToken = data.session?.access_token;
    if (accessToken && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${accessToken}`);
    }
  }

  const response = await fetch(`${baseUrl}${path}`, { ...init, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = typeof body.detail === 'string' ? body.detail : Array.isArray(body.detail) ? body.detail.map((item: {msg?: string}) => item.msg).filter(Boolean).join('; ') : '';
    throw new Error(detail || `Request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export type RouteOption = {
  id: string; title: string; mode: string; duration_minutes: number | null;
  distance_km: number | null; accessible: boolean; crowd_level: string;
  notes: string[]; metro_schedule?: MetroSchedule; transfers?:number; legs?:Leg[]; map_segments?:MapSegment[]; geometry?:[number,number][]; is_demo: boolean; rank?: number; data_source?: string;
};
export type Trip = {
  id: string; origin: string; destination: string; mode: string;
  accessibility_needs: string[]; created_at: string; route_title?: string | null;
};

export type Departure = {trip_id:string; route_name:string; scheduled_time:string; route_type:string};
export const api = {
  transitStatus: (signal?:AbortSignal) => request<{status:string}>('/api/transit/status',{signal}),
  departures: (id:string) => request<{results:Departure[];message?:string}>(`/api/transit/departures?${new URLSearchParams({stop_id:id,limit:"8"})}`),
  scheduledJourneys: (origin: string, destination: string, transfers: number, signal?: AbortSignal, mode?: 'bus'|'metro'|'train') => request<ScheduledResponse>(`/api/transit/journeys?${new URLSearchParams({origin_stop_id: origin, destination_stop_id: destination, max_transfers: String(transfers), limit: '10', ...(mode?{route_type:({bus:'3',metro:'1',train:'2'} as const)[mode]}:{})})}`, {signal}),
  routes: (origin: string, destination: string, wheelchair: boolean, modes = 'all', signal?: AbortSignal) =>
    request<{origin:string;destination:string;results:RouteOption[];data_status:string;message?:string}>(
      `/api/routes?origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&wheelchair_accessible=${wheelchair}&modes=${encodeURIComponent(modes)}`, {signal}
    ),
  me: () => request<{user:{id:string;email:string|null}}>('/api/me'),
  trips: () => request<{trips:Trip[]}>('/api/trips'),
  saveTrip: (payload: {origin:string;destination:string;mode:'bus'|'metro'|'cab'|'walk'|'mixed';accessibility_needs:string[]}) =>
    request<{trip:Trip}>('/api/trips', {method:'POST', body:JSON.stringify(payload)}),
  feedback: (payload:{category:'accessibility'|'route'|'vehicle'|'app'|'other';message:string}) =>
    request('/api/feedback', {method:'POST', body:JSON.stringify(payload)}),
};

/** Wake a sleeping free-tier backend (e.g. Render) as soon as the page opens. */
export function wakeBackend() { void fetch(`${baseUrl}/health`).catch(() => {}); }
