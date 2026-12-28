BEGIN;
CREATE TABLE IF NOT EXISTS civic_users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL,
 email text NOT NULL UNIQUE,
 password_hash text NOT NULL,
 role text NOT NULL CHECK(role IN ('admin','supervisor','crew','resident')),
 city text CHECK(city IN ('kanpur','saharanpur')),
 active boolean NOT NULL DEFAULT true,
 CHECK(role = 'admin' OR city IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS civic_sessions (
 token_hash text PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES civic_users(id) ON DELETE CASCADE,
 expires timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS civic_sessions_expiry ON civic_sessions(expires);
CREATE TABLE IF NOT EXISTS civic_auth_limits (
 key text PRIMARY KEY,
 hits integer NOT NULL,
 expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS civic_shift_settings (
 city text PRIMARY KEY CHECK(city IN ('kanpur','saharanpur')),
 settings jsonb NOT NULL,
 updated_by uuid NOT NULL REFERENCES civic_users(id),
 updated_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
