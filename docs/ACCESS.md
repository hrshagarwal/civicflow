# CivicFlow account access

The portal supports four roles. Staff actions are checked by the API as well as the interface.

| Role | Permissions |
| --- | --- |
| Resident | Register or log in to access the portal, view reports, photograph and report heaps. |
| Crew | Resident actions, plus clearance decisions for heaps in the assigned city. Read the city's published shift settings and follow its route. |
| Ward supervisor | Crew actions, edit report observations, change priorities/depot/distance/capacity, and publish shift settings in the assigned city. |
| Admin | Both cities; create accounts, change roles/city, disable accounts, reset other users' passwords. |

Scope is currently a **city**, not an individual ward. Crews share city shift settings; individual vehicle assignments and stored route snapshots are not implemented. Routes recalculate from current reports. Device-only reports, sample data and browser settings remain local; API permissions protect shared records.

## Local setup and credentials

The supplied Neon host did not resolve, so `.env.local` explicitly enables `DEV_LOCAL_DATABASE=true` for this computer. The development database lives in ignored `.civicflow-local/`. The portal labels this mode. It never synchronizes these local records/accounts to Neon automatically. This mode is disabled whenever `NODE_ENV=production`.

Stop the development server before running `node --env-file=.env.local --import tsx scripts/setup-accounts.ts --local` to create missing demo accounts; the local database supports a single process. Passwords are generated randomly, hashed with Node's scrypt before database storage, and saved privately in ignored `.env.accounts.local`. Existing accounts/passwords are left untouched on subsequent runs.

Accounts created by the script:

- `admin@civicflow.local`
- `supervisor.kanpur@civicflow.local`
- `crew.kanpur@civicflow.local`
- `resident@civicflow.local`
- `supervisor.saharanpur@civicflow.local`
- `crew.saharanpur@civicflow.local`

The first page presents **Login** and **Register**. Read existing demo account passwords from the private local file. These are demo addresses; they do not send email. Registration creates a Resident account and signs it in immediately. Registration cannot create staff or admin accounts. An admin can create staff accounts through **My account → Manage accounts** and privately provide passwords to their owners. Email verification and email password recovery are not implemented.

In local demo mode, the login page also provides a grouped dropdown for all six demo accounts. It displays the selected email and demo password and signs in through the regular login API with one click. These existing local demo accounts use the requested shared password. The demo panel is not rendered when local development storage is disabled or in production.

Successful login or registration opens `/dashboard` with the account's role and assigned city. The dashboard checks the session on the server; signed-out visitors are sent to `/?signin=1`. Signing out returns to the login page. Already signed-in visitors opening `/` go directly to their dashboard. The heap API retains its existing public GET/POST contract; this login gate applies to portal pages, while shared mutations also enforce staff roles.

Run `node scripts/check-accounts.mjs` to check local login, role scope, admin authorization and logout without printing credentials.

## Neon / production

1. Correct the connection host in `.env.local` using Neon Connect. Rotate the database password that was shared in chat.
2. Stop the local server. Run `node --env-file=.env.local --import tsx scripts/setup-accounts.ts` (without `--local`). This adds the account tables to Neon and creates missing accounts there; it preserves existing reports. Apply `migrations/001-accounts.sql` to existing installations. A new installation also needs `schema.sql`.
3. Set `DEV_LOCAL_DATABASE=false`, then restart. Configure `DATABASE_URL` and `RATE_LIMIT_SALT` in hosting. Use HTTPS and a trusted proxy that replaces `X-Forwarded-For`.
4. Keep `.env.local`, `.env.accounts.local` and `.civicflow-local/` out of Git. Credentials in the private file are for the database used when setup ran; local and hosted accounts are separate.

The old `CREW_CODE` value is retained in the environment but grants **no access by default**. An explicit `ALLOW_LEGACY_CREW_CODE=true` enables legacy header authentication for existing integrations and bypasses city/role restrictions; leave it unset for role-based access.

## Sessions and endpoints

- `POST /api/auth/login`: email/password; rate limited per account and proxy-provided IP.
- `POST /api/auth/register`: name/email/password/city; creates a Resident session, rate limited per proxy-provided IP.
- `GET /api/auth/session`: current public user fields; never a password hash or token.
- `POST /api/auth/logout`: revokes the session.
- `GET/POST/PATCH /api/admin/users`: admin-only account management. Admins cannot change their own role/active state here. Account updates revoke existing sessions.
- `GET /api/settings?city=kanpur`: published city shift settings.
- `PUT /api/settings?city=kanpur`: admin or assigned supervisor only.
- `PATCH /api/heaps/{id}`: a signed-in crew member may clear in their city; supervisors/admins may also edit report observations. Residents cannot mutate shared heaps.

Sessions use random opaque tokens in HttpOnly, SameSite=Strict cookies, with Secure in production, and expire after 12 hours. Only token hashes are stored in the database. Role/active state is read on each request, and cross-origin mutations are rejected. Sessions are not stored in localStorage. The approach follows [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
