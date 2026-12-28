# CivicFlow shared reports

Optional: without `DATABASE_URL` the app keeps reports on each device. Use Node 22 and npm.

## Setup with Neon Free

1. In the [Neon console](https://console.neon.tech), choose the Free plan and create a dedicated project and database. Pick a region near your server. See the [console guide](https://neon.com/docs/get-started/signing-up).
2. Open the SQL Editor on the target branch and database. Run the entire contents of `schema.sql` once. The application never creates or resets tables.
3. Click Connect on the project dashboard. Select the same database, enable connection pooling for serverless use and copy the Postgres connection string including its SSL options. See [connection instructions](https://neon.com/docs/connect/connect-from-any-app).
4. Create an untracked `.env.local` here. Set `DATABASE_URL` to the connection string and `RATE_LIMIT_SALT` to a stable random secret. Generate the secret with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Set up the role accounts using [ACCESS.md](ACCESS.md). Keep these variables server-side. Restart after changing them.
5. Run `npm ci`, then `npm run dev`. Open [Kanpur heaps](http://localhost:3000/api/heaps?city=kanpur). Use HTTPS for devices. For production run `npm run build` then `npm start`.
6. `npm test` runs these routes against in-memory Postgres (PGlite, a single session). It never touches the hosted database.

## HTTP contract

Use JSON request bodies. All routes return 503 `{"error":"not_configured"}` without DATABASE_URL. Database failures return 503 database_unavailable. Other errors use the same JSON envelope.

- **GET /api/heaps?city=kanpur** accepts kanpur or saharanpur. Returns `{heaps,serverTime}` with open heaps only. Add `&since=2026-06-01T00:00:00.000Z` for changes including cleared rows. Use a timezone-qualified ISO timestamp and URL-encode offsets. Save serverTime per city after applying the response. The boundary is inclusive, so upsert by id and remove cleared entries from the active map. Invalid parameters return 400 invalid_query.
- **POST /api/heaps** accepts e.g. `{"clientId":"01-example","city":"kanpur","lat":26.452,"lng":80.3068,"size":2,"days":1,"water":true}`. Generate a fresh crypto.randomUUID() per observation and reuse it for retries. IDs are global, 1–128 ASCII letters, digits, underscores or hyphens. First submission wins even if a retry changes data. A new heap returns 201 `{heap}`. A merge or replay returns 200 `{heap}`. The nearest open heap within 30 m keeps its position, maximum size, earliest firstSeen and any positive water observation. Only distinct reports increment reports.
- **PATCH /api/heaps/{id}** requires a UUID and a signed-in session. Crew members may clear heaps in their assigned city; supervisors may also edit observations in their city, and admins may act in both cities. Missing or unauthorized credentials return 403 forbidden. The old x-crew-code header is disabled unless explicitly enabled for legacy integrations; see [ACCESS.md](ACCESS.md). Send one or more of water, size and days to replace those values. Send `{"clear":true,"proof":"no-photo"}` to clear. Proof alone also clears. All three values photo-clear, photo-still-visible and no-photo record a clearance decision. No image is uploaded. Returns 200 `{heap}`, 404 not_found or 409 already_cleared. Clears are final.

Size is 1, 2 or 3. Days is an integer from 0 through 36500 on input. Water is boolean. Coordinates must be numeric and within 1700 m of Kanpur (26.4520, 80.3068) or Saharanpur (29.9660, 77.5480), using the planner's local distance approximation. Invalid fields and extra properties return 400 invalid_report, invalid_patch or invalid_id.

A heap includes id, city, lat, lng, size, days, water, reports, firstSeen, updatedAt, cleared and nullable proof. Days counts complete 24-hour periods since firstSeen. Aging alone does not update updatedAt. Recalculate using firstSeen and serverTime between full refreshes.

## Privacy and retries

GET and POST are public. Limit access at the hosting layer if locations are sensitive. Configure a trusted reverse proxy to **overwrite** X-Forwarded-For with the connecting IP and block direct origin access. Otherwise clients can spoof the first address. Missing or invalid addresses share one bucket. POST and PATCH each allow 30 attempts per IP per 60 seconds including retries and invalid inputs, then returns 429 rate_limited. Only an HMAC is stored, keyed by RATE_LIMIT_SALT or, if absent, DATABASE_URL. Expired buckets are pruned on POST. Receipts retain hashed report IDs for deduplication. Do not put personal data in IDs. Disable request body, IP and sensitive header logging in hosting infrastructure.

Import listHeaps(city, since?), reportHeap(input) and updateHeap(id, changes, crewCode) from src/lib/sync.ts. A transient POST failure returns `{queued:true}` when localStorage succeeds. The browser stores the report including coordinates until acknowledged. Storage failures propagate. The module retries on import when online and on the online event. Call flushReports() manually after service recovery or after the rate window expires if connectivity never changed. PATCH is never queued and crew codes are never persisted.

