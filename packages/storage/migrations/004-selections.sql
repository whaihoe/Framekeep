BEGIN IMMEDIATE;
CREATE TABLE selection (
 id TEXT PRIMARY KEY,
 source TEXT NOT NULL REFERENCES revision(id),
 label TEXT NOT NULL,
 mask TEXT NOT NULL,
 UNIQUE(source,label)
) STRICT;
PRAGMA user_version = 4;
COMMIT;
