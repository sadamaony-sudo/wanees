-- ============================================================
-- Wanees · Cloudflare D1 schema
-- شغّله مرة واحدة على الداتابيز: wrangler d1 execute wanees --remote --file schema.sql
-- أو من الداشبورد: D1 → wanees → Console → الصق الملف كله → Execute
-- كل الأوامر آمنة للتشغيل أكتر من مرة (IF NOT EXISTS).
-- ============================================================

PRAGMA foreign_keys = ON;

-- ---------- المستخدمين ----------
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,          -- ULID-ish random id
  email         TEXT NOT NULL UNIQUE,      -- lowercase, trimmed
  pw_hash       TEXT NOT NULL,             -- PBKDF2-SHA256, hex
  pw_salt       TEXT NOT NULL,             -- random 16 bytes, hex
  pw_iter       INTEGER NOT NULL,          -- iterations used for this hash
  created_at    INTEGER NOT NULL,          -- unix ms
  last_login_at INTEGER,
  disabled      INTEGER NOT NULL DEFAULT 0,
  is_admin      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS users_email_idx ON users(email);

-- ---------- الجلسات (JWT + إمكانية إلغاء) ----------
CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,             -- = jti في الـ JWT
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked    INTEGER NOT NULL DEFAULT 0,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);

-- ---------- عدّاد الاستخدام اليومي لكل مستخدم ----------
CREATE TABLE IF NOT EXISTS usage_daily (
  user_id TEXT NOT NULL,
  day     TEXT NOT NULL,                   -- YYYY-MM-DD بتوقيت APP_TZ
  chat    INTEGER NOT NULL DEFAULT 0,
  search  INTEGER NOT NULL DEFAULT 0,
  image   INTEGER NOT NULL DEFAULT 0,
  tts     INTEGER NOT NULL DEFAULT 0,
  voice   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);

-- ---------- عدّاد الاستخدام اليومي الكلي (حماية التكلفة) ----------
CREATE TABLE IF NOT EXISTS usage_global (
  day   TEXT PRIMARY KEY,
  total INTEGER NOT NULL DEFAULT 0
);

-- ---------- تحديد المعدل (منع تخمين الباسورد) ----------
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,           -- مثال: login:email:x@y.com
  window_start INTEGER NOT NULL,           -- unix ms
  count        INTEGER NOT NULL
);

-- ---------- سجل بسيط للأحداث المهمة (اختياري، للتصحيح) ----------
CREATE TABLE IF NOT EXISTS events (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ts      INTEGER NOT NULL,
  user_id TEXT,
  kind    TEXT NOT NULL,
  detail  TEXT
);
CREATE INDEX IF NOT EXISTS events_ts_idx ON events(ts);
