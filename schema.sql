BEGIN;
CREATE TABLE heaps (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 city text NOT NULL CHECK (city IN ('kanpur','saharanpur')),
 lat double precision NOT NULL CHECK(lat BETWEEN -90 AND 90),
 lng double precision NOT NULL CHECK(lng BETWEEN -180 AND 180),
 size smallint NOT NULL CHECK(size BETWEEN 1 AND 3),
 first_seen timestamptz NOT NULL,
 water boolean NOT NULL,
 reports integer NOT NULL DEFAULT 1 CHECK(reports > 0),
 proof text CHECK(proof IN ('photo-clear','photo-still-visible','no-photo')),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX heaps_sync ON heaps(city,updated_at);
CREATE TABLE heap_receipts (
 client_hash text PRIMARY KEY,
 heap_id uuid NOT NULL REFERENCES heaps(id)
);
CREATE TABLE heap_limits (
 ip_hash text PRIMARY KEY,
 expires timestamptz NOT NULL,
 hits integer NOT NULL
);
CREATE INDEX heap_expiry ON heap_limits(expires);
COMMIT;
