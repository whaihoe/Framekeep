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
  const version = db.prepare("PRAGMA user_version").get()!.user_version;
  if (!readOnly && version === 0)
    db.exec(
      readFileSync(
        new URL("../migrations/001-workspace.sql", import.meta.url),
        "utf8",
      ),
    );
  if (!readOnly && (version === 0 || version === 1))
    db.exec(
      readFileSync(
        new URL("../migrations/002-images.sql", import.meta.url),
        "utf8",
      ),
    );
  if (db.prepare("PRAGMA user_version").get()!.user_version !== 2) {
    db.close();
    throw Error("Unsupported project version");
  }
  return db;
}
export function list(db: DatabaseSync) {
  return db
    .prepare(
      "SELECT r.id,title,x,y FROM revision r JOIN position p ON r.seq=p.revision_seq ORDER BY r.seq",
    )
    .all()
    .map(({ id, title, x, y }) => ({
      id,
      title,
      position: { x, y },
      parents: [],
    }));
}
export function preview(db: DatabaseSync, id: string) {
  return db.prepare("SELECT thumbnail FROM image_data WHERE asset_id=?").get(id)
    ?.thumbnail as Uint8Array | undefined;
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
export class InvalidImage extends Error {}
export async function addImage(db: DatabaseSync, title: string, bytes: Buffer) {
  if (!bytes.length || bytes.length > maxBytes) throw new InvalidImage();
  const decoded = await decodePng(bytes).catch(() => {
    throw new InvalidImage();
  });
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
        'INSERT INTO revision(id,title,image_id,recipe) VALUES (?,?,?,\'{"kind":"import"}\')',
      )
      .run(id, title, id);
    const x = db
      .prepare("SELECT coalesce(max(x)+330,0) AS x FROM position")
      .get()!.x;
    db.prepare("INSERT INTO position VALUES (?,?,0)").run(seq, x);
    db.exec("COMMIT");
    return id;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

async function decodePng(bytes: Buffer) {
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
