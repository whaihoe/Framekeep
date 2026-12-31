import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8" }).trimEnd();
const local =
  /(?:^|\/)(?:\.icm|\.data|generated_images|outputs?|screenshots?|test-results|playwright-report|captures|renders|comfyui|node_modules|dist|coverage)(?:\/|$)|\.(?:png|apng|jpe?g|jfif|webp|gif|avif|heic|heif|bmp|tiff?|ico|svgz?|psd|exr|mov|mp4|webm|mkv|m4v|sqlite[^/]*|db(?:-shm|-wal)?|safetensors|ckpt|zip|7z|tar|gz)$/i;
const privatePath =
  /(?:^|\/)(?:\.env(?!\.example$)(?:\..*)?|\.npmrc|\.netrc|\.ssh|\.aws|\.codex|\.vscode|\.idea|credentials\.json|id_(?:rsa|ed25519)|.*\.(?:log|p12|pfx|key|pem|har|bak|dump))$/i;
const secret =
  /(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-proj-)[\w-]{30,}|https?:\/\/[^/\s:@]+:[^/\s@]+@)/i;
const seen = new Set();
function check(tree) {
  const files = git("ls-tree", "-rz", tree).split("\0").filter(Boolean);
  const pending = [];
  for (const file of files) {
    const tab = file.indexOf("\t");
    const path = file.slice(tab + 1);
    const [, type, oid] = file.slice(0, tab).split(" ");
    // The synthetic landscape is the only reviewed media in the public tree.
    if (
      path === "docs/canvas.png" &&
      oid === "bb40920785bc4c535e2ca3bf686d184c432a7312"
    )
      continue;
    if (
      type !== "blob" ||
      local.test(path) ||
      privatePath.test(path) ||
      /\.(?:idea|vscode|ssh|aws|codex)\//i.test(path)
    )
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
    if (secret.test(blob.toString()))
      throw Error(
        "Possible credential in commit " +
          tree.slice(0, 10) +
          ". Remove it before publishing.",
      );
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

const zero = /^0+$/;
function checkRange(base, tip) {
  if (![base, tip].every((value) => /^[a-f0-9]{40}$/.test(value)))
    throw Error("Expected Git commit IDs.");
  // A new branch has no previous tip. Exclude only commits already on main.
  if (zero.test(base)) {
    const main = git(
      "for-each-ref",
      "--format=%(objectname)",
      "refs/remotes/origin/main",
    );
    if (main && main !== tip) base = main;
  }
  const range = zero.test(base) ? tip : base + ".." + tip;
  const commits = git("rev-list", range).split("\n").filter(Boolean);
  for (const commit of new Set([tip, ...commits])) check(commit);
}
if (process.argv.includes("--push")) {
  for (const line of readFileSync(0, "utf8")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)) {
    const [, tip, target, base] = line.split(" ");
    if (target === "refs/heads/main")
      throw Error(
        "Open a pull request from a topic branch instead of pushing to main.",
      );
    if (!zero.test(tip)) checkRange(base, tip);
  }
} else if (process.argv[2] === "--range")
  checkRange(process.argv[3], process.argv[4]);
else check(git("write-tree"));
