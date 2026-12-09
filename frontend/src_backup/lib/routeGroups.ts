import type { RouteOption } from './api';

export type RouteGroup = RouteOption & { departures: RouteOption[] };

// Group the same displayed line, direction and boarding/transfer/alighting stops.
// Different services sharing a name but having different stops remain separate.
export function groupRoutes(routes: RouteOption[]): RouteGroup[] {
  const groups = new Map<string, RouteGroup>();
  for (const route of routes) {
    const legs = route.legs;
    const key = legs?.length
      ? JSON.stringify(['scheduled', ...legs.map(l => [l.route_type, l.route_name, l.origin_stop_id, l.destination_stop_id])])
      : JSON.stringify(['other', route.id, route.mode, route.is_demo]);
    const current = groups.get(key);
    if (!current) {
      groups.set(key, { ...route, departures: [route] });
      continue;
    }
    const signature = (r: RouteOption) => JSON.stringify(r.legs?.map(l => [l.trip_id, l.scheduled_departure, l.scheduled_arrival]));
    if (!current.departures.some(r => signature(r) === signature(route))) current.departures.push(route);
  }
  return Array.from(groups.entries()).map(([key,group], index) => {
    group.departures.sort((a,b) => (Date.parse(a.legs?.[0]?.scheduled_departure ?? '') || 0) - (Date.parse(b.legs?.[0]?.scheduled_departure ?? '') || 0));
    // Card summary corresponds to the earliest returned departure, not a different trip.
    return { ...group.departures[0], id: `route-group-${key}`, rank: index + 1, departures: group.departures };
  });
}
