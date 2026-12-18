-- Rally D1 schema. Dates are 'YYYY-MM-DD' text, timestamps are unix ms. Weekdays: bit 0 = Mon .. bit 6 = Sun.
CREATE TABLE users(
  id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, display_name TEXT NOT NULL,
  avatar_color TEXT NOT NULL DEFAULT '#B52B70', is_public INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE TABLE sessions(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE rooms(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, icon INTEGER NOT NULL DEFAULT 0, icon_colors TEXT,
  mode TEXT NOT NULL CHECK(mode IN ('mutual','managed')), created_by TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL,
  admin_transferred INTEGER NOT NULL DEFAULT 0); -- managed: the admin may hand the role over once
CREATE TABLE room_members(
  room_id TEXT NOT NULL REFERENCES rooms(id), user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('member','admin')), joined_at TEXT, left_at TEXT,
  status TEXT NOT NULL CHECK(status IN ('pending','active','archived')), count_on_profile INTEGER NOT NULL DEFAULT 1,
  -- Days on which this member's habits count: [COALESCE(track_from,joined_at), earlier of track_to and left_at). An admin of a managed room never ticks,
  -- so the creator starts with an empty window (track_to = joined_at); admin transfer opens it for the old admin (track_from = that day) and closes it for the new one (track_to = that day).
  track_from TEXT, track_to TEXT,
  PRIMARY KEY(room_id,user_id));
CREATE TABLE invites(
  id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id), code TEXT NOT NULL UNIQUE, token TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES users(id)); -- no expiry
-- Edits are versioned: changing title / category / days ends the old row (archived_at = that day) and inserts a new row
-- (same origin_id, valid_from = that day), so old days keep their old name and schedule. Archiving only sets archived_at.
CREATE TABLE habits(
  id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id), origin_id TEXT NOT NULL, title TEXT NOT NULL,
  category INTEGER CHECK(category IS NULL OR category BETWEEN 0 AND 11), days INTEGER NOT NULL DEFAULT 127 CHECK(days BETWEEN 1 AND 127),
  once INTEGER NOT NULL DEFAULT 0, -- 1 = no weekdays (days stays 127): on the list until the member ticks it, then it counts once, on that day
  per TEXT CHECK(per IS NULL OR per IN ('week','month')), target INTEGER CHECK(target IS NULL OR target BETWEEN 1 AND 31), -- "X a week" / "Y a month": a goal per calendar week (Mon-Sun) or month, completed by `target` ticks on different days; once=0, days=127
  assigned_to TEXT, -- managed rooms: JSON array of user ids (sorted) who get a tick box; NULL = every non-admin member (also the future ones). Versioned like title and days.
  valid_from TEXT NOT NULL, archived_at TEXT);
CREATE TABLE checkins(
  id TEXT PRIMARY KEY, habit_id TEXT NOT NULL REFERENCES habits(id), user_id TEXT NOT NULL REFERENCES users(id),
  date TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE(habit_id,user_id,date));
CREATE TABLE follows(follower_id TEXT NOT NULL, followee_id TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','accepted')), created_at INTEGER NOT NULL, PRIMARY KEY(follower_id,followee_id));
CREATE TABLE room_invites_direct(room_id TEXT NOT NULL, from_user TEXT NOT NULL, to_user TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(room_id,to_user));
CREATE TABLE blocks(user_id TEXT NOT NULL, blocked_user_id TEXT NOT NULL, PRIMARY KEY(user_id,blocked_user_id));
CREATE TABLE notifications(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT NOT NULL, payload TEXT NOT NULL, read_at INTEGER, created_at INTEGER NOT NULL);
CREATE INDEX idx_members_user ON room_members(user_id,status);
CREATE INDEX idx_habits_room ON habits(room_id);
CREATE INDEX idx_habits_origin ON habits(origin_id);
CREATE INDEX idx_checkins_habit_date ON checkins(habit_id,date);
CREATE INDEX idx_checkins_user_date ON checkins(user_id,date);
CREATE TABLE IF NOT EXISTS rate_limits(key TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);
-- social: lists of followers / following and requests are looked up by followee
CREATE INDEX IF NOT EXISTS idx_follows_followee ON follows(followee_id,status);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id,created_at);
CREATE TABLE IF NOT EXISTS password_resets(token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL);
