import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
test("migration preserves parent order and rejects invalid history and job results", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(
      readFileSync("packages/storage/migrations/001-workspace.sql", "utf8"),
    );
    db.exec(`INSERT INTO asset VALUES ('img',10,10,'image');
 INSERT INTO revision VALUES (1,'a','A','img','{}'),(2,'b','B','img','{}'),(3,'c','C','img','{}');
 INSERT INTO parent VALUES (3,2,0),(3,1,1);`);
    assert.deepEqual(
      db
        .prepare(
          "SELECT parent_seq FROM parent WHERE child_seq=3 ORDER BY slot",
        )
        .all()
        .map((r) => r.parent_seq),
      [2, 1],
    );
    for (const edge of ["1,3,0", "2,1,2", "4,1,0", "3,1,0"])
      assert.throws(
        () => db.exec("INSERT INTO parent VALUES (" + edge + ")"),
        /constraint/i,
      );
    assert.throws(
      () =>
        db.exec("INSERT INTO job VALUES ('req','{}','succeeded',NULL,NULL)"),
      /constraint/i,
    );
  } finally {
    db.close();
  }
});
