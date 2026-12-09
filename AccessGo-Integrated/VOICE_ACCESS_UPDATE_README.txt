AccessGo voice and accessibility update
--------------------------------------
Apply after AccessGo_Route_Data_Update.zip (the prior updates are required).
Extract this archive over AccessGo-Integrated. No .env or Supabase tables are modified.
Restart the frontend: npm.cmd run dev

Six preferences only: ramps/lifts, wheelchair, accessible station toilets, high contrast,
large text and voice guidance. Physical choices are strict documented-facility filters;
app display/speech preferences never exclude a transport mode. Existing saved wheelchair
preference is preserved. When bus/rail data does not document the physical requirement,
those services are excluded, not falsely marked inaccessible or accessible. Turn off
physical filters only if the user does not need those facilities. Metro facilities are
operator-published network design, not real-time operational guarantees.

Voice: tab to Plan journey by voice, press Enter, allow microphone. Speak a source,
listen to up to three choices, say option number, repeat for destination, say keep/change
for preferences, answer yes/no, and confirm the search. The app speaks up to three results.
Speech recognition is browser-dependent (English India); network recognition and permission
may be needed. Dropdowns remain keyboard accessible. No continuous background recording.

Fare sources: CMRL official single journey matrix updated 9 October 2026:
https://chennaimetrorail.org/wp-content/uploads/2026/10/Fare-Table.pdf
Transcribed Phase I station rows that had complete extracted values (40 origin rows,
41 destination columns). Kilpauk origin row was incomplete in extraction and is not
represented as current; old GTFS fare rules are explicitly labelled older records.
No Phase II schedule coverage added. CMRL network facilities and frequency source retained
from prior update. Exact individual train IDs and stop-level departure times are not
available from the current frequency timetable. Do not extend expired GTFS Metro calendar.
MTC/suburban rail numbers and times are read from installed GTFS API. Bus/rail fare rules
and individual vehicle accessibility are not included. No fabricated fares or facilities.
No operator website redirection in route details; Google Maps button retained intentionally.

Validation: TypeScript check of active entrypoint and imported components passed. Fare
lookup and strict accessibility filters passed Node assertions. Full Vite build blocked by
native dependency availability in the test container, and live microphone/browser behavior
must be tested in the user's environment. No changes to backend or database schema.
