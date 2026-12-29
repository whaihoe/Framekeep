BEGIN IMMEDIATE;
CREATE TABLE image_data (
  asset_id TEXT PRIMARY KEY REFERENCES asset(id),
  original BLOB NOT NULL,
  thumbnail BLOB NOT NULL
) STRICT;
PRAGMA user_version = 2;
COMMIT;
