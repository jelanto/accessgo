AccessGo - Google-only sign-in and saved journey management

Apply after AccessGo_View_Saved_Journeys.zip and the preceding updates. Includes the journey-management changes from AccessGo_Journey_Management_Login_Update.zip, but removes email/password sign-in, registration and password recovery from the frontend.

1. Stop the frontend with Ctrl+C. Extract this ZIP into AccessGo-Integrated with overwrite. No .env files are included.
2. If not already applied, run supabase/manage_saved_journeys.sql in your existing Supabase SQL Editor. This enables authenticated users to delete and update accessibility preferences on their own trips. Requires the earlier saved_journeys_fix.sql migration, which must not be rerun after deleting journeys because it can reimport legacy records.
3. In Supabase Authentication > Sign In / Providers, keep Google enabled and disable the Email provider and any other unwanted sign-in providers. Keep Allow new users to sign up enabled for new Google users. Keep the existing URL configuration and Google credentials. Do not delete existing Auth users: their saved journeys depend on user IDs. Existing email-only users may need to link a Google identity before losing email access.
4. Start frontend with npm.cmd run dev. Refresh localhost:5173. Sign out and test Continue with Google, then save, view and remove a journey and clear a journey's recorded preferences.

Backend restart is not needed. Existing account records and saved trips are not deleted by this patch. Provider changes must be performed in your own Supabase dashboard; removing frontend fields does not itself disable server-side email authentication.

Validation: active frontend TypeScript check passed. Unused IndiaMap.tsx was excluded because react-leaflet types are unavailable in the test environment. No email/password or recovery authentication calls remain in frontend/src. Live OAuth and database permissions require testing in your project.
