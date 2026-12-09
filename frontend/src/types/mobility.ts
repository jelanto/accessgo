export type TransportMode = 'metro' | 'bus' | 'train' | 'walk' | 'multimodal';
export type StopMode = 'metro' | 'bus' | 'train';
export type MobilityProfile = 'wheelchair' | 'visual' | 'hearing' | 'elderly' | 'general';

export interface AccessibilityPreferences {
  mobilityProfile: MobilityProfile;
  stepFreeOnly: boolean;
  avoidStairs: boolean;
  requireRampOrLift: boolean;
  audioGuidance: boolean;
  largeText: boolean;
  highContrast: boolean;
}

export interface StopAccessibilityInfo {
  wheelchairAccessible: boolean;
  stepFreeEntrance: boolean;
  elevatorStatus: 'operational' | 'maintenance' | 'none';
  rampSlopeVerified: boolean;
  tactilePaving: boolean;
  audioAnnouncements: boolean;
  accessibleRestroom: boolean;
  brailleSignage: boolean;
  accessibilityRating: number;
  auditNote: string;
}

export interface GtfsScheduledService {
  id: string;
  lineCode: string;
  lineName: string;
  destination: string;
  mode: StopMode;
  headwayMin: number;
  offsetMin: number;
  firstHour: number;
  lastHour: number;
  wheelchairBay: boolean;
  lowFloor: boolean;
  platformOrBay: string;
  fareInr: number;
}

export interface TransitStop {
  id: string;
  name: string;
  city: string;
  zone: string;
  lat: number;
  lng: number;
  modes: StopMode[];
  lines: string[];
  accessibility: StopAccessibilityInfo;
  services: GtfsScheduledService[];
}

export interface UpcomingDeparture {
  serviceId: string;
  lineCode: string;
  lineName: string;
  destination: string;
  mode: StopMode;
  departureTime: string;
  minutesAway: number;
  wheelchairBay: boolean;
  lowFloor: boolean;
  platformOrBay: string;
  fareInr: number;
}

export interface RouteStep {
  id: string;
  mode: TransportMode;
  instruction: string;
  distanceKm: number;
  durationMin: number;
  accessibilityNote: string;
  stepFree: boolean;
}

export interface PlannedRoute {
  id: string;
  title: string;
  mode: TransportMode;
  originId: string;
  originName: string;
  destinationId: string;
  destinationName: string;
  distanceKm: number;
  durationMin: number;
  fareInr: number;
  transfers: number;
  stepFree: boolean;
  wheelchairVerified: boolean;
  accessibilityScore: number;
  matchReasons: string[];
  warnings: string[];
  geometry: [number, number][];
  routingSource: 'osrm' | 'corridor';
  steps: RouteStep[];
}

export interface SavedJourneyRecord {
  id: string;
  userId: string;
  originId: string;
  originName: string;
  destinationId: string;
  destinationName: string;
  mode: TransportMode;
  routeTitle: string;
  distanceKm: number;
  durationMin: number;
  accessibilityScore: number;
  stepFree: boolean;
  notes: string;
  createdAtIso?: string;
}
