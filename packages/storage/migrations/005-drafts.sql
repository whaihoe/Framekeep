BEGIN IMMEDIATE;
ALTER TABLE editor ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
CREATE TABLE checkpoint (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL REFERENCES revision(id),
  name TEXT NOT NULL,
  created INTEGER NOT NULL,
  draft TEXT NOT NULL CHECK(json_valid(draft))
) STRICT;
CREATE INDEX checkpoint_source ON checkpoint(source);
PRAGMA user_version = 5;
COMMIT;
