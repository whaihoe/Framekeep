BEGIN IMMEDIATE;
CREATE TABLE editor (
  revision_id TEXT PRIMARY KEY REFERENCES revision(id),
  draft TEXT CHECK(json_valid(draft)),
  archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1))
) STRICT;
CREATE TABLE submission (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL REFERENCES revision(id),
  proposal TEXT NOT NULL CHECK(json_valid(proposal)),
  receipt TEXT,
  state TEXT NOT NULL CHECK(state IN ('sending','pending','failed','complete')),
  result TEXT REFERENCES revision(id)
) STRICT;
CREATE TABLE settings (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
PRAGMA user_version = 3;
COMMIT;
