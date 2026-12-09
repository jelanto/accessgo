# AccessGo route data update

Apply this archive to the existing `AccessGo-Integrated` project root after stopping the frontend. It replaces six frontend source files. No `.env`, Supabase schema, backend executable, GTFS archive, or user records are overwritten. Start the frontend again with `npm.cmd run dev`.

## What changed
- Search bus, metro and train modes independently. For Chennai bus alternatives, use up to three matching or nearby stops within 750 metres at each end. Try direct journeys for those pairs, then one-transfer journeys for the first two pairs if needed. No timetable is fabricated if there is no match. The same service sequence is displayed once using the preferred returned stop pair, with its returned departure/arrival times grouped. This is a bounded search, not an exhaustive route planner.
- Use the official CMRL Phase 1 Blue/Green/inter-corridor frequency timetable where both endpoints belong to a supported direct service and installed GTFS has no matching active metro service. The old metro GTFS calendar is expired. The published frequency is not a precise departure at an intermediate station; use the CMRL planner link for station times and fares. Phase 2 and cross-line transfer planning are not included in this supplement. No exact travel duration is invented.
- Replace generic accessibility warning with published metro facilities and station-specific information for Alandur/Egmore. Design features are not live availability. No wheelchair, ramp or low-floor status is fabricated for a bus.
- Where a through Chennai bus itinerary is not returned, show a separate button for actual published nearby departures (not a route to the selected destination). Tamil Nadu demo hub data remains labelled sample data.

## Sources (retrieved 9 Dec 2026)
- CMRL timetable effective 24 Nov 2026: https://chennaimetrorail.org/wp-content/uploads/2026/11/First-and-last-train-timings_terminal_w.e.f.-24.11.2026.pdf
- CMRL operator station list: https://chennaimetrorail.org/bd-category/business-development/to-know-station-wise/
- CMRL accessibility: https://chennaimetrorail.org/facilities-for-differently-abled-people/
- Alandur station: https://chennaimetrorail.org/station-information/arignar-anna-alandur-metro/
- Egmore station: https://chennaimetrorail.org/station-information/egmore-metro/
- CMRL travel planner: https://travelplanner.chennaimetrorail.org/
- MTC journey planner: https://mtcbus.tn.gov.in/
- Existing local Chennai GTFS (see original feed licence and attribution before public use). `stops.txt` lacks `wheelchair_boarding`; `trips.txt` lacks `wheelchair_accessible`. No actual wheelchair vehicle allocation data are available.

## Verification
Active frontend TypeScript type-check passes using dependencies from the supplied second project, excluding the unused legacy `IndiaMap.tsx` module whose dependency was unavailable in this environment. Metro route matching, bus candidate selection, and grouping smoke tests pass. Checked the installed bus feed for direct Alandur-to-Egmore services between the tested nearby stops: none found on the tested service date; one-transfer and nearby departure searches remain available. Full Vite build and browser/.NET end-to-end tests were not run here. Test `Alandur → Egmore` using `Bus, metro and train`, and `Kelambakkam Bus Terminal → T. Nagar Bus Terminus` using `Bus only` on your computer. Timetable coverage depends on selected stops and current time.
