PRAGMA foreign_keys = OFF;

CREATE TABLE units_new (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  sort_order INTEGER NOT NULL UNIQUE CHECK (sort_order BETWEEN 1 AND 10)
);

INSERT INTO units_new (id, title, sort_order)
SELECT id, title, sort_order FROM units;

DROP TABLE units;
ALTER TABLE units_new RENAME TO units;

PRAGMA foreign_keys = ON;
