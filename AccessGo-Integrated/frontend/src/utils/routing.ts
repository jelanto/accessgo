
import type {
  AccessibilityPreferences,
  PlannedRoute,
  RouteStep,
  StopMode,
  TransitStop,
  TransportMode,
  UpcomingDeparture,
} from '../types/mobility.ts';

const EARTH_RADIUS_KM = 6371;
export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

export function formatClockTime(totalMinutesFromMidnight: number): string {
  const normalized = ((totalMinutesFromMidnight % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const mins = normalized % 60;

  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function getUpcomingDepartures(
  stop: TransitStop,
  referenceDate: Date = new Date(),
  maxItems: number = 8
): UpcomingDeparture[] {
  const nowMin = referenceDate.getHours() * 60 + referenceDate.getMinutes();
  const departures: UpcomingDeparture[] = [];

  for (const svc of stop.services) {
    const startMin = svc.firstHour * 60 + svc.offsetMin;
    const endMin = svc.lastHour * 60 + 55;

    let nextMin = startMin;

    if (nowMin > startMin && nowMin <= endMin) {
      const stepsSinceStart = Math.ceil(
        (nowMin - startMin) / svc.headwayMin
      );
      nextMin = startMin + stepsSinceStart * svc.headwayMin;
    } else if (nowMin > endMin) {
      nextMin = startMin + 1440;
    }

    for (let occurrence = 0; occurrence < 2; occurrence += 1) {
      const depMin = nextMin + occurrence * svc.headwayMin;
      const minutesAway = Math.max(1, depMin - nowMin);

      departures.push({
        serviceId: `${svc.id}-${occurrence}`,
        lineCode: svc.lineCode,
        lineName: svc.lineName,
        destination: svc.destination,
        mode: svc.mode,
        departureTime: formatClockTime(depMin),
        minutesAway,
        wheelchairBay: svc.wheelchairBay,
        lowFloor: svc.lowFloor,
        platformOrBay: svc.platformOrBay,
        fareInr: svc.fareInr,
      });
    }
  }

  return departures
    .sort((a, b) => a.minutesAway - b.minutesAway)
    .slice(0, maxItems);
}

export interface StopFilterCriteria {
  query: string;
  mode: 'all' | StopMode;
  wheelchairOnly: boolean;
  operationalLiftOnly: boolean;
  tactileOnly: boolean;
  city: string;
}

export function filterTransitStops(
  stops: TransitStop[],
  criteria: StopFilterCriteria
): TransitStop[] {
  const normalizedQuery = criteria.query.trim().toLowerCase();

  return stops.filter((stop) => {
    if (criteria.city !== 'all' && stop.city !== criteria.city) {
      return false;
    }

    if (criteria.mode !== 'all' && !stop.modes.includes(criteria.mode)) {
      return false;
    }

    if (
      criteria.wheelchairOnly &&
      !stop.accessibility.wheelchairAccessible
    ) {
      return false;
    }

    if (
      criteria.operationalLiftOnly &&
      stop.accessibility.elevatorStatus !== 'operational'
    ) {
      return false;
    }

    if (
      criteria.tactileOnly &&
      !stop.accessibility.tactilePaving
    ) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    const haystack = [
      stop.name,
      stop.city,
      stop.zone,
      ...stop.lines,
      ...stop.modes,
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });
}

function interpolateCorridor(
  origin: TransitStop,
  destination: TransitStop,
  curveOffsetLat: number,
  curveOffsetLng: number
): [number, number][] {
  const points: [number, number][] = [];
  const segments = 12;

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const arch = Math.sin(t * Math.PI);

    const lat =
      origin.lat +
      (destination.lat - origin.lat) * t +
      curveOffsetLat * arch;

    const lng =
      origin.lng +
      (destination.lng - origin.lng) * t +
      curveOffsetLng * arch;

    points.push([
      Number(lat.toFixed(5)),
      Number(lng.toFixed(5)),
    ]);
  }

  return points;
}

// A stop is considered step-free in the demo when it has
// a step-free entrance and an operational lift or a ramp.
function isStopStepFree(stop: TransitStop): boolean {
  return (
    stop.accessibility.stepFreeEntrance &&
    (
      stop.accessibility.elevatorStatus === 'operational' ||
      stop.accessibility.rampSlopeVerified
    )
  );
}

// Check the sample bus service information at a stop.
function hasAccessibleBusService(stop: TransitStop): boolean {
  return stop.services.some(
    (service) =>
      service.mode === 'bus' &&
      service.lowFloor &&
      service.wheelchairBay
  );
}

export function scoreRouteForPreferences(
  route: {
    mode: TransportMode;
    stepFree: boolean;
    wheelchairVerified: boolean;
    transfers: number;
    distanceKm: number;
    origin: TransitStop;
    destination: TransitStop;
  },
  prefs: AccessibilityPreferences
): {
  score: number;
  matchReasons: string[];
  warnings: string[];
} {
  let score = 65;

  const matchReasons: string[] = [];
  const warnings: string[] = [];

  // Step-free accessibility
  if (route.stepFree) {
    score += 15;
    matchReasons.push('Demo data indicates step-free access');
  } else {
    score -= prefs.stepFreeOnly || prefs.avoidStairs ? 35 : 12;
    warnings.push('Step-free access is not indicated in the demo data');
  }

  // Wheelchair accessibility
  if (route.wheelchairVerified) {
    score += 12;
    matchReasons.push('Demo data indicates wheelchair boarding support');
  } else if (
    prefs.requireRampOrLift ||
    prefs.mobilityProfile === 'wheelchair'
  ) {
    score -= 25;
    warnings.push('Wheelchair ramp, lift or boarding support is not indicated');
  }

  const bothTactile =
    route.origin.accessibility.tactilePaving &&
    route.destination.accessibility.tactilePaving;

  const bothAudio =
    route.origin.accessibility.audioAnnouncements &&
    route.destination.accessibility.audioAnnouncements;

  const bothBraille =
    route.origin.accessibility.brailleSignage &&
    route.destination.accessibility.brailleSignage;

  // Visual impairment profile
  if (prefs.mobilityProfile === 'visual') {
    if (bothTactile) {
      score += 8;
      matchReasons.push('Tactile paving indicated at both stops');
    } else {
      score -= 12;
      warnings.push('Tactile paving is not indicated at both stops');
    }

    if (bothAudio) {
      score += 8;
      matchReasons.push('Audio announcements indicated at both stops');
    } else {
      score -= 8;
      warnings.push('Audio announcements are not indicated at both stops');
    }

    if (bothBraille) {
      score += 5;
      matchReasons.push('Braille signage indicated at both stops');
    } else {
      warnings.push('Braille signage is not indicated at both stops');
    }
  }

  // Audio guidance preference
  if (prefs.audioGuidance && bothAudio) {
    score += 5;
    matchReasons.push('Audio guidance support indicated');
  }

  // Hearing impairment profile
  if (prefs.mobilityProfile === 'hearing') {
    warnings.push(
      'Visual display and text-alert information is not available in the demo dataset'
    );
  }

  // Elderly profile
  if (prefs.mobilityProfile === 'elderly') {
    if (route.transfers === 0) {
      score += 12;
      matchReasons.push('Direct journey with no transfers');
    } else {
      score -= route.transfers * 8;
      warnings.push('Journey includes transfers');
    }

    if (route.distanceKm <= 3) {
      score += 8;
      matchReasons.push('Relatively short journey distance');
    } else if (route.distanceKm > 8) {
      score -= 12;
      warnings.push('Long journey distance');
    }
  } else {
    if (route.transfers === 0) {
      score += 6;
      matchReasons.push('Direct journey with no transfers');
    } else {
      score -= route.transfers * 5;
    }
  }

  // Wheelchair users should avoid long walking segments.
  if (
    route.mode === 'walk' &&
    route.distanceKm > 2.5 &&
    prefs.mobilityProfile === 'wheelchair'
  ) {
    score -= 25;
    warnings.push('Long walking or mobility segment');
  }

  // Visual and hearing profiles should not receive
  // unsupported accessibility claims.
  if (
    prefs.mobilityProfile === 'hearing' &&
    route.mode === 'walk'
  ) {
    warnings.push('Pedestrian visual-alert information is unavailable');
  }

  const clampedScore = Math.max(
    10,
    Math.min(99, Math.round(score))
  );

  return {
    score: clampedScore,
    matchReasons,
    warnings,
  };
}

export function planAccessibleRoutes(
  origin: TransitStop,
  destination: TransitStop,
  prefs: AccessibilityPreferences,
  modeFilter: 'all' | TransportMode = 'all',
  osrmRoadGeometry?: [number, number][] | null
): PlannedRoute[] {
  if (origin.id === destination.id) {
    return [];
  }

  const straightKm = haversineKm(
    origin.lat,
    origin.lng,
    destination.lat,
    destination.lng
  );

  const roadKm = Math.max(
    0.6,
    Number((straightKm * 1.24).toFixed(1))
  );

  const isIntercity =
    origin.city !== destination.city || straightKm > 35;

  const originStepFree = isStopStepFree(origin);
  const destinationStepFree = isStopStepFree(destination);

  const bothStepFree =
    originStepFree && destinationStepFree;

  const bothWheelchairAccessible =
    origin.accessibility.wheelchairAccessible &&
    destination.accessibility.wheelchairAccessible;

  const candidates: PlannedRoute[] = [];

  // 1. Metro route
  if (
    !isIntercity &&
    (
      origin.modes.includes('metro') ||
      destination.modes.includes('metro')
    )
  ) {
    const directMetro =
      origin.modes.includes('metro') &&
      destination.modes.includes('metro');

    const distanceKm = Number((straightKm * 1.15).toFixed(1));

    const durationMin = Math.max(
      8,
      Math.round(distanceKm * 2.3 + (directMetro ? 6 : 14))
    );

    const stepFree = bothStepFree;
    const wheelchairVerified =
      stepFree && bothWheelchairAccessible;

    const transfers = directMetro ? 0 : 1;

    const scored = scoreRouteForPreferences(
      {
        mode: directMetro ? 'metro' : 'multimodal',
        stepFree,
        wheelchairVerified,
        transfers,
        distanceKm,
        origin,
        destination,
      },
      prefs
    );

    const steps: RouteStep[] = [
      {
        id: 'metro-1',
        mode: 'walk',
        instruction: `Enter ${origin.name} using the available station entrance.`,
        distanceKm: 0.2,
        durationMin: 3,
        accessibilityNote: origin.accessibility.auditNote,
        stepFree: originStepFree,
      },
      {
        id: 'metro-2',
        mode: 'metro',
        instruction: directMetro
          ? `Board the demo metro service toward ${destination.name}.`
          : `Board the demo metro service and transfer toward ${destination.name}.`,
        distanceKm: Number(
          Math.max(0.5, distanceKm - 0.4).toFixed(1)
        ),
        durationMin: Math.max(4, durationMin - 6),
        accessibilityNote:
          'Accessibility details are based on sample project data.',
        stepFree,
      },
      {
        id: 'metro-3',
        mode: 'walk',
        instruction: `Exit at ${destination.name} using the available station entrance.`,
        distanceKm: 0.2,
        durationMin: 3,
        accessibilityNote: destination.accessibility.auditNote,
        stepFree: destinationStepFree,
      },
    ];

    candidates.push({
      id: `route-metro-${origin.id}-${destination.id}`,
      title: directMetro
        ? 'Metro Direct'
        : 'Metro + Transfer',
      mode: directMetro ? 'metro' : 'multimodal',
      originId: origin.id,
      originName: origin.name,
      destinationId: destination.id,
      destinationName: destination.name,
      distanceKm,
      durationMin,
      fareInr: Math.min(
        50,
        Math.max(20, Math.round(distanceKm * 3.5))
      ),
      transfers,
      stepFree,
      wheelchairVerified,
      accessibilityScore: scored.score,
      matchReasons: scored.matchReasons,
      warnings: scored.warnings,
      geometry: interpolateCorridor(
        origin,
        destination,
        0.0045,
        -0.0035
      ),
      routingSource: 'corridor',
      steps,
    });
  }

  // 2. Bus / Intercity Coach
  {
    const busDistance = roadKm;

    const busDuration = isIntercity
      ? Math.max(45, Math.round((busDistance / 52) * 60))
      : Math.max(12, Math.round(busDistance * 3.6 + 6));

    const busServiceAvailable =
      hasAccessibleBusService(origin) &&
      hasAccessibleBusService(destination);

    const stepFree =
      bothStepFree && busServiceAvailable;

    const wheelchairVerified =
      stepFree && bothWheelchairAccessible;

    const scored = scoreRouteForPreferences(
      {
        mode: 'bus',
        stepFree,
        wheelchairVerified,
        transfers: 0,
        distanceKm: busDistance,
        origin,
        destination,
      },
      prefs
    );

    const busGeometry =
      osrmRoadGeometry && osrmRoadGeometry.length >= 2
        ? osrmRoadGeometry
        : interpolateCorridor(
            origin,
            destination,
            -0.005,
            0.004
          );

    candidates.push({
      id: `route-bus-${origin.id}-${destination.id}`,
      title: isIntercity
        ? 'TNSTC Demo Coach'
        : 'MTC Demo Bus',
      mode: 'bus',
      originId: origin.id,
      originName: origin.name,
      destinationId: destination.id,
      destinationName: destination.name,
      distanceKm: busDistance,
      durationMin: busDuration,
      fareInr: isIntercity
        ? Math.round(busDistance * 1.45)
        : Math.min(
            45,
            Math.max(15, Math.round(busDistance * 2.2))
          ),
      transfers: 0,
      stepFree,
      wheelchairVerified,
      accessibilityScore: scored.score,
      matchReasons: scored.matchReasons,
      warnings: scored.warnings,
      geometry: busGeometry,
      routingSource:
        osrmRoadGeometry && osrmRoadGeometry.length >= 2
          ? 'osrm'
          : 'corridor',
      steps: [
        {
          id: 'bus-1',
          mode: 'walk',
          instruction: `Proceed to the bus bay at ${origin.name}.`,
          distanceKm: 0.1,
          durationMin: 2,
          accessibilityNote:
            'Boarding information is based on sample project data.',
          stepFree: originStepFree,
        },
        {
          id: 'bus-2',
          mode: 'bus',
          instruction: `Board the demo bus service toward ${destination.name}.`,
          distanceKm: Number(
            Math.max(0.4, busDistance - 0.2).toFixed(1)
          ),
          durationMin: Math.max(8, busDuration - 4),
          accessibilityNote: busServiceAvailable
            ? 'Sample data indicates low-floor bus and wheelchair bay support.'
            : 'Low-floor and wheelchair bay information is not indicated in the sample data.',
          stepFree,
        },
        {
          id: 'bus-3',
          mode: 'walk',
          instruction: `Alight at ${destination.name} bus bay.`,
          distanceKm: 0.1,
          durationMin: 2,
          accessibilityNote: destination.accessibility.auditNote,
          stepFree: destinationStepFree,
        },
      ],
    });
  }

  // 3. Suburban / Southern Railway
  if (
    isIntercity ||
    origin.modes.includes('train') ||
    destination.modes.includes('train')
  ) {
    const trainKm = Number((straightKm * 1.18).toFixed(1));

    const trainMin = isIntercity
      ? Math.max(40, Math.round((trainKm / 68) * 60))
      : Math.max(10, Math.round(trainKm * 2.5 + 8));

    const stepFree = bothStepFree;
    const wheelchairVerified =
      stepFree && bothWheelchairAccessible;

    const transfers =
      origin.modes.includes('train') &&
      destination.modes.includes('train')
        ? 0
        : 1;

    const scored = scoreRouteForPreferences(
      {
        mode: 'train',
        stepFree,
        wheelchairVerified,
        transfers,
        distanceKm: trainKm,
        origin,
        destination,
      },
      prefs
    );

    candidates.push({
      id: `route-train-${origin.id}-${destination.id}`,
      title: isIntercity
        ? 'Southern Railway Demo Route'
        : 'Suburban / MRTS Demo Route',
      mode: 'train',
      originId: origin.id,
      originName: origin.name,
      destinationId: destination.id,
      destinationName: destination.name,
      distanceKm: trainKm,
      durationMin: trainMin,
      fareInr: isIntercity
        ? Math.round(trainKm * 0.95)
        : 15,
      transfers,
      stepFree,
      wheelchairVerified,
      accessibilityScore: scored.score,
      matchReasons: scored.matchReasons,
      warnings: scored.warnings,
      geometry: interpolateCorridor(
        origin,
        destination,
        0.0085,
        0.0065
      ),
      routingSource: 'corridor',
      steps: [
        {
          id: 'train-1',
          mode: 'walk',
          instruction: `Use the available entrance at ${origin.name}.`,
          distanceKm: 0.2,
          durationMin: 4,
          accessibilityNote: origin.accessibility.auditNote,
          stepFree: originStepFree,
        },
        {
          id: 'train-2',
          mode: 'train',
          instruction: `Travel by demo train service toward ${destination.name}.`,
          distanceKm: Number(
            Math.max(0.6, trainKm - 0.4).toFixed(1)
          ),
          durationMin: Math.max(6, trainMin - 8),
          accessibilityNote:
            'Train accessibility information is based on sample project data.',
          stepFree,
        },
        {
          id: 'train-3',
          mode: 'walk',
          instruction: `Exit at ${destination.name}.`,
          distanceKm: 0.2,
          durationMin: 4,
          accessibilityNote: destination.accessibility.auditNote,
          stepFree: destinationStepFree,
        },
      ],
    });
  }

  // 4. Walking route
  // Actual footpath accessibility is not available in the demo dataset.
  if (!isIntercity && roadKm <= 8) {
    const walkMin = Math.max(
      8,
      Math.round(roadKm * 15)
    );

    const stepFree = false;
    const wheelchairVerified = false;

    const scored = scoreRouteForPreferences(
      {
        mode: 'walk',
        stepFree,
        wheelchairVerified,
        transfers: 0,
        distanceKm: roadKm,
        origin,
        destination,
      },
      prefs
    );

    candidates.push({
      id: `route-walk-${origin.id}-${destination.id}`,
      title: 'Walking Route',
      mode: 'walk',
      originId: origin.id,
      originName: origin.name,
      destinationId: destination.id,
      destinationName: destination.name,
      distanceKm: roadKm,
      durationMin: walkMin,
      fareInr: 0,
      transfers: 0,
      stepFree,
      wheelchairVerified,
      accessibilityScore: scored.score,
      matchReasons: scored.matchReasons,
      warnings: [
        ...scored.warnings,
        'Footpath and crossing accessibility has not been checked in the demo data.',
      ],
      geometry:
        osrmRoadGeometry && osrmRoadGeometry.length >= 2
          ? osrmRoadGeometry
          : interpolateCorridor(
              origin,
              destination,
              -0.002,
              -0.002
            ),
      routingSource:
        osrmRoadGeometry && osrmRoadGeometry.length >= 2
          ? 'osrm'
          : 'corridor',
      steps: [
        {
          id: 'walk-1',
          mode: 'walk',
          instruction: `Walk from ${origin.name} toward ${destination.name}.`,
          distanceKm: roadKm,
          durationMin: walkMin,
          accessibilityNote:
            'Footpath, kerb ramp and crossing accessibility are not confirmed.',
          stepFree: false,
        },
      ],
    });
  }

  // 1. Apply the selected transport mode filter.
  let filtered = candidates;

  if (modeFilter !== 'all') {
    filtered = filtered.filter(
      (route) => route.mode === modeFilter
    );
  }

  // 2. Step-free routes only.
  // Exclude routes that are not marked step-free.
  if (prefs.stepFreeOnly) {
    filtered = filtered.filter(
      (route) => route.stepFree
    );
  }

  // 3. Avoid stairs.
  // Every route step must indicate step-free access.
  // Unknown or unsupported steps are excluded.
  if (prefs.avoidStairs) {
    filtered = filtered.filter(
      (route) =>
        route.steps.length > 0 &&
        route.steps.every(
          (step) => step.stepFree === true
        )
    );
  }

  // 4. Require ramp or lift support at both stops.
  if (prefs.requireRampOrLift) {
    filtered = filtered.filter(
      (route) =>
        isStopStepFree(origin) &&
        isStopStepFree(destination)
    );
  }

  // 5. Sort by accessibility score, then travel time.
  return filtered.sort(
    (a, b) =>
      b.accessibilityScore - a.accessibilityScore ||
      a.durationMin - b.durationMin
  );
}
