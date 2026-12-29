-- One database per local project. Enable foreign_keys on every connection.
PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

CREATE TABLE asset (
  id TEXT PRIMARY KEY,
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  kind TEXT NOT NULL CHECK (kind IN ('image', 'mask'))
) STRICT;

-- A child always has a higher sequence than its parents, ruling out cycles.
CREATE TABLE revision (
  seq INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  image_id TEXT NOT NULL REFERENCES asset(id),
  recipe TEXT NOT NULL CHECK (json_valid(recipe))
) STRICT;

CREATE TABLE parent (
  child_seq INTEGER NOT NULL REFERENCES revision(seq),
  parent_seq INTEGER NOT NULL REFERENCES revision(seq),
  slot INTEGER NOT NULL CHECK (slot IN (0, 1)),
  PRIMARY KEY (child_seq, slot),
  UNIQUE (child_seq, parent_seq),
  CHECK (parent_seq < child_seq)
) STRICT;
CREATE INDEX by_parent ON parent(parent_seq);

CREATE TABLE position (
  revision_seq INTEGER PRIMARY KEY REFERENCES revision(seq),
  x REAL NOT NULL,
  y REAL NOT NULL
) STRICT;

CREATE TABLE job (
  request_id TEXT PRIMARY KEY,
  command TEXT NOT NULL CHECK (json_valid(command)),
  status TEXT NOT NULL CHECK (status IN ('queued','running','succeeded','failed','cancelled')),
  provider_id TEXT,
  result_seq INTEGER UNIQUE REFERENCES revision(seq),
  CHECK ((status = 'succeeded') = (result_seq IS NOT NULL))
) STRICT;

PRAGMA user_version = 1;
COMMIT;
