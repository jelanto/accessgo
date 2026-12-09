# AccessGo — Complete consolidated project

> **Deploying online for free:** see DEPLOYMENT_GUIDE.md. **Latest changes:** see VOICE_AND_BOOKING_UPDATE_README.md.

This archive consolidates the original integrated project and all subsequent patches through AccessGo_Backend_Build_Fix.zip. It includes the React/Vite frontend, .NET 10 backend, bundled Chennai GTFS and Tamil Nadu sample data, Google-only login, accessibility and voice features, notification panel, and saved journey management. The latest reported voice-input problem is not fixed by this consolidation.

## Run on Windows

Requirements: Node.js (22 recommended), npm, .NET 10 SDK, and a configured Supabase project for account features.

Extract the archive into a NEW folder. Do not overwrite your current working project. Open the extracted AccessGo-Integrated folder in VS Code.

Copy frontend/.env and backend/.env from your current working copy into the corresponding folders of this copy. They are intentionally excluded from this archive. For a fresh setup, copy the respective .env.example files to .env and enter your own credentials. Use the public/publishable key in the frontend; never put a service role secret there.

Terminal 1 (from project root):

```powershell
cd backend
dotnet run --project AccessGo.Api --urls http://localhost:8000
```

Terminal 2 (from project root):

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Open http://localhost:5173/ . Stop any old servers first to avoid port conflicts. Verify http://localhost:8000/health and http://localhost:8000/api/transit/status .

## Existing Supabase project

Continue using the same Supabase project and Google OAuth configuration. Your live users and saved journeys are stored there; they are not exported in this archive. Keep Google enabled and Email disabled, with new-user signup enabled and http://localhost:5173/ allowed as a redirect URL. Do not rerun migrations already applied, particularly saved_journeys_fix.sql, which may reimport previously deleted legacy records.

For a new database only, review supabase/schema.sql, then apply supabase/saved_journeys_fix.sql, supabase/manage_saved_journeys.sql and supabase/bookings.sql in that order. For an existing database, apply supabase/bookings.sql (new, and safe to rerun) and otherwise use only unapplied compatible migrations; do not replace existing tables.

## Data and feature limitations

- Chennai GTFS is a scheduled timetable, not live vehicle tracking. Verify feed attribution, redistribution licence and freshness before public deployment. Feed attributed to Ithu Ungal Soththu / ChennaiGTFS (https://github.com/ungalsoththu/ChennaiGTFS).
- Tamil Nadu statewide transport data contains 36 illustrative hubs, not verified statewide schedules. Bus and rail fare and accessibility data are incomplete. Supplementary Metro data and fare tables are included; they do not guarantee current station-specific departures or equipment operation.
- Voice recognition depends on browser support (Chrome or Edge), microphone permission and the browser's online speech service. The voice engine was rebuilt for speed and accuracy; see VOICE_AND_BOOKING_UPDATE_README.md.
- Seat booking is a prototype: no payment, operators are not notified, and other passengers' seat occupancy is simulated. Sign-in is required to save journeys and book seats; run supabase/bookings.sql to enable booking.
- Notifications are local application events, not live transport alerts.
- Legacy source files and earlier patch notes remain for reference; use the active frontend and backend directories. Older patch installation instructions do not need to be followed again.

## Verify after extracting

```powershell
# In frontend
npm.cmd run build
# In backend
dotnet build -c Release
```

This consolidated archive was verified for ZIP integrity and exact latest patch contents, not independently built or run. No .NET SDK is available in the assembly environment. Existing local configuration and any manual edits made on the user's computer are not captured.
