BEGIN IMMEDIATE;
-- Some early projects reached schema 5 before settings was added to 003.
CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
PRAGMA user_version = 6;
COMMIT;
