PRAGMA foreign_keys = ON;

CREATE TABLE units (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  sort_order INTEGER NOT NULL UNIQUE CHECK (sort_order BETWEEN 1 AND 8)
);

CREATE TABLE audio_assets (
  key TEXT PRIMARY KEY CHECK (length(key) = 64 AND key NOT GLOB '*[^0-9a-f]*'),
  r2_key TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL DEFAULT 'audio/mpeg',
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  etag TEXT
);

CREATE TABLE words (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  word TEXT NOT NULL,
  word_key TEXT NOT NULL UNIQUE,
  meaning TEXT NOT NULL,
  phonetic TEXT,
  example TEXT,
  audio_key TEXT REFERENCES audio_assets(key),
  sort_order INTEGER NOT NULL CHECK (sort_order BETWEEN 1 AND 10),
  UNIQUE (unit_id, sort_order)
);

CREATE INDEX words_unit_order_idx ON words(unit_id, sort_order);
CREATE INDEX words_audio_key_idx ON words(audio_key);
