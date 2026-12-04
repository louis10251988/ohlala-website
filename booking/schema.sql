-- Apply this in the Cloudflare D1 console for the database bound as BOOKING_DB.
-- One JSON document per stylist keeps the booking record in a single row.

CREATE TABLE IF NOT EXISTS booking_docs (
  key TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
