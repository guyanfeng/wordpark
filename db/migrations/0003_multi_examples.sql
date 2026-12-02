PRAGMA foreign_keys = OFF;

CREATE TABLE words_new (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  word TEXT NOT NULL,
  word_key TEXT NOT NULL UNIQUE,
  meaning TEXT NOT NULL,
  phonetic TEXT,
  examples TEXT NOT NULL DEFAULT '[]',
  audio_key TEXT REFERENCES audio_assets(key),
  sort_order INTEGER NOT NULL CHECK (sort_order BETWEEN 1 AND 10),
  UNIQUE (unit_id, sort_order)
);

INSERT INTO words_new (
  id,
  unit_id,
  word,
  word_key,
  meaning,
  phonetic,
  examples,
  audio_key,
  sort_order
)
SELECT
  id,
  unit_id,
  word,
  word_key,
  meaning,
  phonetic,
  CASE
    WHEN example IS NOT NULL AND trim(example) != '' THEN json_array(trim(example))
    ELSE '[]'
  END,
  audio_key,
  sort_order
FROM words;

DROP TABLE words;
ALTER TABLE words_new RENAME TO words;

CREATE INDEX words_unit_order_idx ON words(unit_id, sort_order);
CREATE INDEX words_audio_key_idx ON words(audio_key);

PRAGMA foreign_keys = ON;
