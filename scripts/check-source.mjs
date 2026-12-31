import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8" }).trimEnd();
const local =
  /(?:^|\/)(?:\.icm|\.data|generated_images|outputs?|screenshots?|test-results|playwright-report|captures|renders|comfyui|node_modules|dist|coverage)(?:\/|$)|\.(?:png|apng|jpe?g|jfif|webp|gif|avif|heic|heif|bmp|tiff?|ico|svgz?|psd|exr|mov|mp4|webm|mkv|m4v|sqlite[^/]*|db(?:-shm|-wal)?|safetensors|ckpt|zip|7z|tar|gz)$/i;
const seen = new Set();
function check(tree) {
  const files = git("ls-tree", "-rz", tree).split("\0").filter(Boolean);
  const pending = [];
  for (const file of files) {
    const tab = file.indexOf("\t");
    const path = file.slice(tab + 1);
    const [, type, oid] = file.slice(0, tab).split(" ");
    if (type !== "blob" || local.test(path))
      throw Error(
        "Local file or media in commit " +
          tree.slice(0, 10) +
          ". Keep generated files outside Git.",
      );
    if (!seen.has(oid)) {
      seen.add(oid);
      pending.push(oid);
    }
  }
  if (!pending.length) return;
  const batch = (args, options = {}) =>
    execFileSync("git", ["cat-file", ...args], {
      input: pending.join("\n") + "\n",
      ...options,
    });
  const sizes = batch(["--batch-check=%(objectsize)"])
    .toString()
    .trim()
    .split("\n")
    .map(Number);
  if (sizes.some((size) => size > 2 * 1024 * 1024))
    throw Error("Review large files before publishing.");
  const bytes = batch(["--batch"], {
    maxBuffer: sizes.reduce((a, b) => a + b, 0) + pending.length * 100,
  });
  let offset = 0;
  for (const size of sizes) {
    const start = bytes.indexOf(10, offset) + 1;
    const blob = bytes.subarray(start, start + size);
    if (
      blob.includes(0) ||
      /data:image\/[^,]{1,80};base64,[a-z0-9+/]{100}/i.test(blob.toString())
    )
      throw Error(
        "Binary or embedded image in commit " +
          tree.slice(0, 10) +
          ". Keep local output outside Git.",
      );
    offset = start + size + 1;
  }
}
if (process.argv.includes("--push")) {
  const zero = /^0+$/;
  for (const line of readFileSync(0, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)) {
    const [, tip, , base] = line.split(" ");
    if (zero.test(tip)) continue;
    const range = zero.test(base)
      ? [tip, "--not", "--remotes=origin"]
      : [base + ".." + tip];
    const commits = git("rev-list", ...range)
      .split("\n")
      .filter(Boolean);
    for (const commit of new Set([tip, ...commits])) check(commit);
  }
} else check(git("write-tree"));
