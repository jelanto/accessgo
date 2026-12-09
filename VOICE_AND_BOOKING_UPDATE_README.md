# AccessGo — voice fix and seat booking update

## Update 4 (latest): shorter voice questions

- The "keep or change" question and the six separate yes/no questions are gone.
- New voice journey order: starting point → destination → **how do you want to travel** (metro,
  bus, train, "bus or metro", public transport, taxi/auto, walking, cycling, or any) → **any travel
  needs** in one sentence ("wheelchair and lifts", "toilets", or "none"; "same" keeps the current
  ones) → search → choose an option → book.
- Accessibility page, "Set preferences by voice": say every setting you want on in one sentence
  ("wheelchair and voice guidance"), then yes to save.
- Yes/no is still used only where a confirmation matters: checking a place name, staff assistance,
  and confirming a booking.

## Update 3: phones and tablets

- Checked at 320, 375, 768, 1024 and 1440 px wide: no sideways scrolling on the planner, route
  details, booking dialog, seat map or settings. On phones the hero illustration is hidden so the
  planner comes first, the header fits on small screens, and "Book seats" is full width.
- The dev server now forwards `/api` and `/health` to the backend, so the app works from a phone or
  tablet on the same Wi-Fi: open `http://<your-PC-IP>:5173` (find the IP with `ipconfig`).
  Allow port 5173 in Windows Firewall if asked.
- Over plain `http://<IP>`, browsers block the microphone and Google sign-in will not return to
  that address. For voice and sign-in on other devices, deploy with HTTPS or use an
  HTTPS tunnel such as Cloudflare Tunnel, and add that address to Supabase → Authentication → URL
  Configuration → Redirect URLs.
- Voice input needs Chrome or Edge (desktop or Android) or Safari on iPhone/iPad. Firefox has no
  speech recognition; the dropdowns and screen-reader support still work there.

## Update 2

- **Sign-in is required to save journeys and book seats.** Route search, voice and accessibility
  settings still work without signing in. "Book seats" and "Save this journey" open Google sign-in
  for signed-out users; after the Google redirect, the same search reopens and the booking form
  opens automatically. Saved journeys and My bookings ask signed-out users to sign in. Journeys
  saved on the device before this change can be moved to the account with one button.
- **"Seat booking tables are not set up" error:** run `supabase/bookings.sql` in the Supabase SQL
  Editor. The message now includes Supabase's own error text.
- **Voice lag, second pass:**
  - The app no longer keeps a second microphone stream open (Windows lowered the prompt volume and it
    could compete with the recogniser). Permission is still requested once at the start.
  - On-device voices are used by default because they start instantly; online "Natural" voices pause
    before every sentence. You can pick any voice under Accessibility → Voice.
  - Fewer, longer speech chunks; the intro is spoken only the first time.
  - A recognised place name is accepted 0.45 s after you stop (other answers 0.9 s).
  - Exact, unambiguous place names skip the extra "Is that right?" question and are read back with
    the next question.
  - The voice panel shows how long the microphone took to start and how quickly your answer was
    taken, so remaining delays can be pinned down.
- **Voice booking** was already included: after a voice search, say "option one", then "book".


This update fixes the slow and inaccurate voice input and adds seat booking (no payments).

## How to install

1. Extract over your project, or into a new folder and copy your `frontend/.env` and `backend/.env` across.
2. Frontend: there is one new package (`qrcode`, for ticket QR codes), so run the install again:
   ```powershell
   cd frontend
   npm.cmd install
   npm.cmd run dev
   ```
3. Supabase (required for booking): open the Supabase SQL Editor and run
   `supabase/bookings.sql` once. It adds two new tables and three functions. It does not change
   `trips`, `profiles` or any existing data, and it is safe to run again.
4. Nothing changed in the .NET backend.

## 1. Voice input: what was wrong and what changed

| Problem | Cause | Fix |
|---|---|---|
| Long pauses after the app speaks | Chrome garbage-collects speech utterances, so the "finished speaking" event often never fired and the app waited for an 8-second (or longer) fallback timer before listening. | Utterances are kept referenced, long text is split into short chunks, and the fallback timer is based on the text length. |
| Slow to respond after you answer | The recogniser waited for Chrome's final result (often 1–3 s after you stop). | Interim results are used. Yes/no and number answers are accepted the moment they are recognised; other answers finish 1.2 s after you stop speaking. |
| First word cut off | You could not tell when the microphone was live. | A short rising tone plays the instant the microphone starts listening. A softer tone confirms each accepted answer. |
| Wrong place recognised | Only one recogniser guess was used, and places were matched by exact text only. | Up to 5 guesses are checked against every stop with fuzzy and "sounds-like" matching (e.g. "egg more" → Egmore, "tambram" → Tambaram, "trichy" → Tiruchirappalli). If one place clearly wins, it asks "Is that right?"; otherwise it reads up to 3 choices. |
| "Two" heard as "to", "yes" heard as "s" | Answers were matched with strict words only. | Tolerant parsing: to/too → 2, tree/free → 3, for → 4, yeah/yep/okay/sure → yes, know/nope → no, plus common Tamil/Hindi replies (aama, seri, illa, venda, haan, nahi). |
| One silent moment ended the whole flow | A "no speech" error stopped everything. | It asks again (up to 3 times) and says why: "I can barely hear you, move closer to the microphone" when the input level is low, or "Sorry, I did not catch that". |
| Permission prompt mid-conversation | The microphone was first opened inside the flow. | Microphone permission is requested once, before the first question. |

Also new:
- **Alt+V** starts or stops voice planning from anywhere on the journey page.
- Say **repeat**, **help** or **stop** at any question.
- A live microphone level bar and "Heard: …" text show what the app is hearing (useful when a sighted helper is assisting).
- **Speech speed** setting on the Accessibility page (Slower to Very fast). Experienced screen-reader users usually prefer faster speech.
- The voice flow is shorter: the extra "Search from A to B?" confirmation was removed because each place is now confirmed.

Browser note: speech recognition works in Google Chrome and Microsoft Edge. It needs an internet
connection (the browser sends audio to its speech service) and microphone permission.

## 2. Seat booking

- Open any bus, metro or train route's details and choose **Book seats**.
- Choose the departure (timetable departures for GTFS routes; a date and 15-minute time slot for
  metro frequency routes and illustrative routes), the number of passengers (1–6) and seats.
- **Seat map** for a city bus, a metro coach and a train chair car, with priority seats, wheelchair
  spaces and doors marked. It works with the keyboard (one Tab stop, arrow keys to move, Enter to
  select) and every seat has a full screen-reader label.
- **Choose best seats for me** picks seats that suit the saved preferences: a wheelchair space for
  wheelchair users (companions seated next to it), priority seats near the door for step-free and
  voice-guidance users, and standard seats otherwise so priority seats stay free.
- Optional **assistance requests**: boarding help, ramp or lift, guidance for a visually impaired
  passenger, help getting off.
- **E-ticket** with booking reference and QR code; **My bookings** tab with upcoming, past and
  cancelled trips; **Cancel booking** releases the seats.
- **Book by voice**: after a voice search, say an option number, then "book". The app asks for the
  number of passengers, departure and assistance, picks the best seats, reads them back, and
  spells the booking reference twice.
- **Reminders**: an in-app notification (spoken if voice guidance is on) 30 minutes before departure,
  and a "Next trip" card on every page.

Storage: signed-in bookings are saved in Supabase through the `book_seats` function, which locks
seats in one transaction, so two people cannot book the same seat. Users can only read their own
bookings. Guests' bookings stay in the browser.

Prototype limits: no payment is taken and operators are not notified. Seats already taken by
"other passengers" are simulated (the same for everyone and on every reload) so the seat map looks
realistic; real bookings made through the app are added on top. Seat layouts are illustrative.
Chennai metro seats are normally unreserved; the prototype reserves them to show the flow.

## Files

New: `frontend/src/lib/voice.ts`, `frontend/src/lib/voiceMatch.ts`, `frontend/src/lib/booking.ts`,
`frontend/src/lib/bookingStore.ts`, `frontend/src/components/BookingDialog.tsx`,
`frontend/src/components/SeatMap.tsx`, `frontend/src/components/TicketCard.tsx`, `supabase/bookings.sql`.
Changed: `frontend/src/components/VoiceJourney.tsx` (rewritten), `frontend/src/App.tsx`,
`frontend/src/styles.css`, `frontend/package.json` and `package-lock.json` (adds `qrcode`; Vite
updated from 6.4.4 to 6.4.6 for a dev-server security fix).

Mobile: the top navigation was hidden on phones, so the Saved journeys and Accessibility pages
could not be reached. It now shows as a scrollable row under the logo.

## What was tested

- `npm run build` (TypeScript check + Vite build) passes.
- Place matching and answer parsing: 19 spoken-place cases and 21 yes/no and number cases.
- Seat logic: layouts, wheelchair and priority selection, full vehicles and taken seats for all three vehicle types.
- `supabase/bookings.sql` was run twice in an embedded PostgreSQL with a Supabase-style `auth.uid()`:
  booking, blocked double booking with full rollback, owner-only access, blocked direct table writes,
  cancellation releasing seats, and rejecting past departures.
- In Chrome with a scripted microphone: the full voice journey (Egmore → Alandur, one silent answer,
  "to" for option 2) through to a confirmed voice booking, and the mouse and keyboard booking flow on
  desktop and phone widths, including cancellation.

Not tested here: a real microphone and Chrome's live speech service, the .NET backend (no .NET SDK
was available; the backend was not changed), and your live Supabase project.
