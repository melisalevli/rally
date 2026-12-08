-- Managed mode: admin transfer and per-member tracking windows. Run ONCE on a database created from the earlier schema.sql:
--   local:  npx wrangler d1 execute cohabit --local  --file=migrations/0001_managed_mode.sql
--   remote: npx wrangler d1 execute cohabit --remote --file=migrations/0001_managed_mode.sql
-- (a fresh database made from the current schema.sql already has these columns and must NOT run this file)
ALTER TABLE rooms ADD COLUMN admin_transferred INTEGER NOT NULL DEFAULT 0;
ALTER TABLE room_members ADD COLUMN track_from TEXT;
ALTER TABLE room_members ADD COLUMN track_to TEXT;
-- Every existing managed-room admin has been admin since the room was created and could never tick: their habits never counted for them.
UPDATE room_members SET track_to=joined_at
  WHERE role='admin' AND joined_at IS NOT NULL AND room_id IN (SELECT id FROM rooms WHERE mode='managed');
