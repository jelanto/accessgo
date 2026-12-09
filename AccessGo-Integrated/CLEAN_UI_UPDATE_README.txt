AccessGo — Clean UI update (apply after AccessGo_Unified_Update.zip)

Stop the frontend Vite server with Ctrl+C. Extract this ZIP over the existing
AccessGo-Integrated folder, allowing replacement of the existing source files.
Only these three frontend source files are included. No .env files, database
scripts, backend code, or dependency changes are included.

Start frontend again using npm.cmd run dev in the frontend folder; keep the
backend running as before. Refresh http://localhost:5173/ with Ctrl+F5.

Changes:
- Six essential accessibility settings; retained preferences are migrated from
  v1 into v2 browser storage. Previously removed preferences are not applied.
- Removed embedded map and route-shape computation from the active planner.
  Open in Google Maps remains an external directions link for the selected
  endpoints, not a guarantee of the same transport service.
- Groups timetable trips by service name, transport mode and exact boarding,
  transfer and alighting stop IDs; individual returned timetable options are
  retained. Distinct journeys using other stops or lines remain separate.
- Removed crowd labels, missing-distance placeholders and repetitive card notes.
  Kept concise scheduled/demo/road labels and accessibility warnings in details.

Validation: TypeScript transpile diagnostics and synthetic route grouping tests
passed. Full frontend build and browser verification were not performed here;
run npm.cmd run build locally if needed. The existing API still returns at most
10 scheduled journeys per query, not the complete timetable. No live tracking
or verified wheelchair access has been added.
