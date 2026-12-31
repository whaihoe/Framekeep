import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";

test("The hook and CI reject an intermediate image even after it is deleted", (t) => {
  const cwd = mkdtempSync(resolve(tmpdir(), "framekeep-guard-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  git("init", "-q");
  git("config", "user.email", "fixture@example.invalid");
  git("config", "user.name", "fixture");
  git("config", "commit.gpgSign", "false");
  const commit = () => {
    git("add", ".");
    git("commit", "-qm", "fixture");
    return git("rev-parse", "HEAD");
  };
  const write = (path, content) => writeFileSync(resolve(cwd, path), content);
  write("app.ts", "export {}");
  const base = commit();
  const guard = (args, input = "") =>
    spawnSync(
      process.execPath,
      [resolve("scripts/check-source.mjs"), ...args],
      { cwd, encoding: "utf8", input },
    );
  const push = (tip, from = base, target = "feature") =>
    guard(
      ["--push"],
      "refs/heads/test " + tip + " refs/heads/" + target + " " + from + "\n",
    );
  assert.equal(push(base).status, 0);
  assert.match(push(base, base, "main").stderr, /pull request/);
  write("screen.PNG", "synthetic");
  commit();
  git("rm", "screen.PNG");
  const tip = commit();
  assert.equal(guard([]).status, 0);
  for (const result of [
    push(tip),
    push(tip, "0".repeat(40)),
    guard(["--range", base, tip]),
  ]) {
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Local file or media/);
  }
  for (const [file, data, pattern] of [
    ["docs/canvas.png", "replacement", /Local file or media/],
    [".env.local", "fixture", /Local file or media/],
    ["renamed.ts", Buffer.from([137, 80, 78, 71, 0, 1]), /Binary or embedded/],
    [
      "inline.ts",
      "data:image/png;base64," + "A".repeat(101),
      /Binary or embedded/,
    ],
    ["token.txt", "sk-proj-" + "z".repeat(35), /Possible credential/],
  ]) {
    if (file.includes("/")) mkdirSync(resolve(cwd, "docs"));
    write(file, data);
    git("add", file);
    assert.match(guard([]).stderr, pattern);
    git("rm", "--cached", file);
  }
});
