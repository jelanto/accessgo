AccessGo unified journey planner update

Extract this ZIP into the existing AccessGo-Integrated folder. Merge folders and replace existing matching files. Do not overwrite or delete your .env files. No new dependencies or database migrations are needed. Restart both servers.

The only journey source/destination fields are in App.tsx. Chennai timetable results and boarding-stop departures are integrated in the route cards. The map follows the selected route; green lines represent supplied GTFS shapes or OSRM road geometry, orange dashed lines are connections only. The legacy TransitPanel file remains on disk but is no longer rendered.

The supplied data contains 6542 GTFS stop records, 5702 of which appear in stop_times; the planner lists those 5702 boarding records and 36 Tamil Nadu demo hubs. Metro calendar CMRL-WD ends 2021-12-31; a current feed is necessary for current scheduled metro results. No service dates have been falsified. Demo estimates are not confirmed service or accessibility data.

Verified: TypeScript syntax transpilation of changed modules, dataset uniqueness, matching Anna Nagar Tower and Alandur, mode filtering, mapping, removal of redundant rendered forms. Not verified: complete frontend build, backend compilation or browser/Google OAuth integration (local dependencies and .NET SDK unavailable).

Existing authentication code, Supabase configuration and tables are unchanged. The original backend calls the trips table; if your existing Supabase project only has saved_journeys and profiles, cloud saving may require a separate schema compatibility update.
