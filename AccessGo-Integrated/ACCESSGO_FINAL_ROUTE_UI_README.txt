AccessGo route search, homepage and notification update

Apply this update after the previous AccessGo_Voice_Search_Fix.zip.
Stop both frontend and backend using Ctrl+C before extracting. Extract into the AccessGo-Integrated folder, preserving paths and allowing replacement of these eight source files. No environment files, transport dataset, account data, or Supabase SQL changes are included.

Backend (PowerShell):
cd "$HOME\Downloads\AccessGo\AccessGo-Integrated\backend"
dotnet run --project AccessGo.Api --urls http://localhost:8000

Frontend (another terminal):
cd "$HOME\Downloads\AccessGo\AccessGo-Integrated\frontend"
npm.cmd run dev

Open http://localhost:5173 and refresh with Ctrl+F5.

Changes:
- Remove duplicate step-free checkbox, promotional personalisation card, support/emergency placeholder card. Retain six preferences and voice controls.
- Search status remains on the Plan a journey tab. Changing locations clears obsolete results/status.
- Notification bell opens a local notification panel with unread count, mark read, clear, keyboard dismissal and local history. Notifications are application events, not live transport alerts, and are stored in this browser only (not synchronized to Supabase).
- Search both directional and nearby stop records up to 750 m, prioritize closer pairs, pass route type to backend, prewarm timetable, publish results mode-by-mode. 45-second search deadline and cancellation remain. Backend transfer lookup indexes only destination-bound trips, binary-searches feasible connections, retains fastest arrival per boarding stop and a bounded set of candidate journeys. Not an exhaustive network routing engine.
- Confirmed accessibility matches remain default. Optional unverified alternatives are visibly labelled and never represented as accessible. Nearby departures are not a through journey. Bus accessibility and fare records remain missing; no fabricated data added. Chennai Metro network design features are not a live equipment check. Statewide dataset remains illustrative. Search covers today's available feed trips, direct/one-transfer options and supported published metro frequencies.

Tested: active frontend TypeScript compilation; eight existing Metro/accessibility assertions; GTFS direct-trip sample; 500 synthetic reference-model checks of indexed connection lookup. .NET SDK unavailable in build environment, so backend compilation/runtime and browser notification/voice behaviour still require local testing.
