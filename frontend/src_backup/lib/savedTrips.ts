import { supabase } from './supabase';
import type { Trip } from './api';

// Authenticated browser requests use the user's JWT and database RLS, not a secret key.
export async function listSavedTrips(userId: string, signal: AbortSignal): Promise<Trip[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.from('trips').select('id,origin,destination,mode,accessibility_needs,created_at,route_title').eq('user_id', userId).order('created_at', { ascending: false }).abortSignal(signal);
  if (error) throw new Error(error.message);
  return (data ?? []) as Trip[];
}
export async function insertSavedTrip(userId: string, trip: Trip, signal: AbortSignal): Promise<Trip> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.from('trips').insert({id:trip.id, user_id:userId, origin:trip.origin, destination:trip.destination, mode:trip.mode, accessibility_needs:trip.accessibility_needs, route_title:trip.route_title}).select('id,origin,destination,mode,accessibility_needs,created_at,route_title').abortSignal(signal).single();
  if (error) throw new Error(error.message);
  return data as Trip;
}

// Confirm the affected row so a missing RLS grant cannot look like success.
export async function deleteSavedTrip(userId:string, tripId:string, signal:AbortSignal):Promise<void>{
  if(!supabase)throw new Error('Supabase is not configured.');
  const {data,error}=await supabase.from('trips').delete().eq('user_id',userId).eq('id',tripId).select('id').abortSignal(signal);
  if(error)throw new Error(error.message);
  if(data?.length!==1)throw new Error('Journey was not removed. Refresh your list and check the delete permission.');
}
export async function clearSavedTripPreferences(userId:string, tripId:string, signal:AbortSignal):Promise<void>{
  if(!supabase)throw new Error('Supabase is not configured.');
  const {data,error}=await supabase.from('trips').update({accessibility_needs:[]}).eq('user_id',userId).eq('id',tripId).select('id').abortSignal(signal);
  if(error)throw new Error(error.message);
  if(data?.length!==1)throw new Error('Preferences were not updated. Refresh your list and check the update permission.');
}
