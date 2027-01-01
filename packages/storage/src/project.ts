import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

export const projectFile =
  process.env.FRAMEKEEP_PROJECT_FILE ||
  fileURLToPath(new URL("../../../.data/project.sqlite", import.meta.url));
export const maxBytes = 12 * 1024 * 1024;
export function openProject(file = projectFile, readOnly = false) {
  if (!readOnly) mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file, { readOnly });
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000");
  const migrations = [
    "001-workspace.sql",
    "002-images.sql",
    "003-editor.sql",
    "004-selections.sql",
    "005-drafts.sql",
    "006-settings.sql",
  ];
  const version = () =>
    Number(db.prepare("PRAGMA user_version").get()!.user_version);
  if (!readOnly) {
    for (const file of migrations.slice(version())) {
      db.exec(
        readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"),
      );
    }
  }
  const compatible =
    readOnly &&
    version() === 5 &&
    db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='settings'",
      )
      .get();
  if (version() !== migrations.length && !compatible) {
    db.close();
    throw Error("Unsupported project version");
  }
  return db;
}
export function list(db: DatabaseSync, editor = false) {
  return db
    .prepare(
      "SELECT r.id,title,x,y,a.width,a.height,json_extract(r.recipe,'$.references') AS refs,(SELECT value FROM settings WHERE name='next:'||r.id) successor,coalesce(e.archived,0) archived, (SELECT count(*) FROM submission WHERE source=r.id AND state IN ('pending','sending')) waiting, (SELECT json_group_array(a.id ORDER BY link.slot) FROM parent link JOIN revision a ON link.parent_seq=a.seq WHERE link.child_seq=r.seq) parents FROM revision r JOIN asset a ON a.id=r.image_id JOIN position p ON r.seq=p.revision_seq LEFT JOIN editor e ON e.revision_id=r.id ORDER BY r.seq",
    )
    .all()
    .map(
      ({
        id,
        title,
        x,
        y,
        parents,
        archived,
        waiting,
        successor,
        refs,
        width,
        height,
      }) => ({
        id,
        title,
        position: { x, y },
        ...(refs && refs !== "[]"
          ? {
              referenceSlots: Object.fromEntries(
                JSON.parse(String(refs)).map(
                  (r: { id: string; slot: number }) => [r.id, r.slot],
                ),
              ),
              references: JSON.parse(String(refs)).map(
                (r: { id: string }) => r.id,
              ),
            }
          : {}),
        ...(successor ? { successor } : {}),
        parents: JSON.parse(String(parents)),
        ...(editor ? { archived: !!archived, waiting, width, height } : {}),
      }),
    );
}
export function preview(db: DatabaseSync, id: string) {
  return db
    .prepare(
      "SELECT thumbnail FROM image_data JOIN revision ON asset_id=image_id WHERE revision.id=?",
    )
    .get(id)?.thumbnail as Uint8Array | undefined;
}
export function move(db: DatabaseSync, id: string, x: number, y: number) {
  return (
    db
      .prepare(
        "UPDATE position SET x=?,y=? WHERE revision_seq=(SELECT seq FROM revision WHERE id=?)",
      )
      .run(x, y, id).changes === 1
  );
}
export function existingImage(db: DatabaseSync, bytes: Buffer) {
  return db
    .prepare(
      "SELECT r.id FROM revision r JOIN image_data ON asset_id=image_id LEFT JOIN editor ON revision_id=r.id WHERE original=? AND coalesce(archived,0)=0 AND NOT EXISTS(SELECT 1 FROM settings WHERE name='next:'||r.id OR (name='decision:'||r.id AND CASE WHEN json_valid(value) THEN json_extract(value,'$.state') END='rejected')) ORDER BY r.seq DESC LIMIT 1",
    )
    .get(bytes)?.id;
}
export class InvalidImage extends Error {}
export async function addImage(db: DatabaseSync, title: string, bytes: Buffer) {
  if (!bytes.length || bytes.length > maxBytes) throw new InvalidImage();
  const decoded = await decodePng(bytes).catch(() => {
    throw new InvalidImage();
  });
  return insertRevision(db, title, bytes, decoded, { kind: "import" }, []);
}
export function insertRevision(
  db: DatabaseSync,
  title: string,
  bytes: Buffer,
  decoded: { width: number; height: number; thumbnail: Buffer },
  recipe: object,
  parents: string[],
  request?: string,
  generation?: string,
  previous?: string,
) {
  const id = randomUUID();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("INSERT INTO asset VALUES (?,?,?,'image')").run(
      id,
      decoded.width,
      decoded.height,
    );
    db.prepare("INSERT INTO image_data VALUES (?,?,?)").run(
      id,
      bytes,
      decoded.thumbnail,
    );
    const { lastInsertRowid: seq } = db
      .prepare(
        "INSERT INTO revision(id,title,image_id,recipe) VALUES (?,?,?,?)",
      )
      .run(id, title, id, JSON.stringify(recipe));
    for (const [slot, parent] of parents.entries())
      db.prepare(
        "INSERT INTO parent VALUES (?,(SELECT seq FROM revision WHERE id=?),?)",
      ).run(seq, parent, slot);
    if (
      request &&
      !db
        .prepare(
          "UPDATE submission SET state='complete',result=? WHERE id=? AND state='pending'",
        )
        .run(id, request).changes
    )
      throw Error("Already processed");
    if (
      generation &&
      !db
        .prepare(
          "UPDATE job SET status='succeeded',result_seq=? WHERE request_id=? AND (status=? OR (status='failed' AND json_extract(command,'$.kind')='codex'))",
        )
        .run(
          seq,
          generation,
          "kind" in recipe && recipe.kind === "codex" ? "queued" : "running",
        ).changes
    )
      throw Error("Already processed");
    const x = db
      .prepare("SELECT coalesce(max(x)+330,0) AS x FROM position")
      .get()!.x;
    if (parents.length) {
      const origin = db
        .prepare(
          "SELECT x,y FROM position JOIN revision ON revision.seq=revision_seq WHERE revision.id=?",
        )
        .get(parents[0])!;
      const y = db
        .prepare("SELECT max(y) AS bottom FROM position WHERE abs(x-?)<310")
        .get(origin.x)!.bottom;
      db.prepare("INSERT INTO position VALUES (?,?,?)").run(
        seq,
        origin.x,
        Number(y) + 320,
      );
    } else db.prepare("INSERT INTO position VALUES (?,?,0)").run(seq, x);
    if (
      generation &&
      "kind" in recipe &&
      (recipe.kind === "codex" || recipe.kind === "local")
    ) {
      const location = db
        .prepare(
          "SELECT json_extract(command,'$.position') AS location FROM job WHERE request_id=?",
        )
        .get(generation)?.location;
      if (location && String(location).startsWith("{")) {
        const { x, y } = JSON.parse(String(location));
        if (Number.isFinite(x) && Number.isFinite(y))
          db.prepare("UPDATE position SET x=?,y=? WHERE revision_seq=?").run(
            x,
            y,
            seq,
          );
      }
    }
    if (previous) {
      const position = db
        .prepare(
          "SELECT x,y FROM position JOIN revision ON revision.seq=revision_seq WHERE revision.id=?",
        )
        .get(previous);
      if (
        !position ||
        db
          .prepare("SELECT 1 FROM settings WHERE name=?")
          .get("next:" + previous)
      )
        throw Error(
          "This version has already changed. Reopen the latest image.",
        );
      db.prepare("UPDATE position SET x=?,y=? WHERE revision_seq=?").run(
        position.x,
        position.y,
        seq,
      );
      db.prepare("INSERT INTO settings VALUES (?,?)").run(
        "next:" + previous,
        id,
      );
      db.prepare(
        "UPDATE settings SET value=? WHERE name='direction' AND value=?",
      ).run(id, previous);
    }
    db.exec("COMMIT");
    return id;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export async function decodePng(bytes: Buffer) {
  // Some PNG decoders only report the first frame of an animation.
  for (
    let offset = 8;
    offset + 12 <= bytes.length;
    offset += 12 + bytes.readUInt32BE(offset)
  ) {
    const chunk = bytes.toString("latin1", offset + 4, offset + 8);
    if (chunk === "acTL") throw new InvalidImage();
    if (chunk === "IDAT") break;
  }
  const image = sharp(bytes, {
    limitInputPixels: 16000000,
    failOn: "warning",
    animated: true,
  });
  const { format, width, height, pages } = await image.metadata();
  if (format !== "png" || (pages ?? 1) !== 1 || width * height > 16000000)
    throw new InvalidImage();
  const thumbnail = await image
    .autoOrient()
    .resize(640, 640, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  return { width, height, thumbnail };
}
