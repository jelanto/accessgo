ACCESSGO - Voice Preferences and Route Search Fix
Apply on top of the previously installed Voice_Access update. Stop both servers before extracting this zip into AccessGo-Integrated. Existing .env files, database, data files and other UI remain untouched.

Changes: a dedicated six-question spoken preference editor with confirmation; editable preference controls even during searches; retained unfiltered results with immediate strict filtering; explicit no-match and cancellation states; 18-second deadline for main route requests; immediate published Metro direct/one-interchange results; reduced backend transfer scanning and HTTP request cancellation. Only documented physical facilities are matched. Interface settings do not exclude vehicles. No new bus accessibility data is claimed.

Verification: active frontend TypeScript check passed (unused legacy IndiaMap excluded because react-leaflet unavailable in test environment). Eight logic assertions passed. .NET SDK and browser microphone were unavailable here: build and test on your PC.

Test Metro: Alandur Metro -> Egmore Metro, Metro only, wheelchair selected. Test interchange: Guindy Metro -> Egmore Metro. Test bus: Kelambakkam Bus Terminal -> T. Nagar Bus Terminus, bus only, with physical preferences off only if not needed. Then select wheelchair to verify undocumented bus options are hidden; turn it off only if safe to do so and observe that previously fetched options reappear. Test voice: Accessibility tab -> Set preferences by voice -> allow microphone -> answer yes/no/keep -> confirm save.
