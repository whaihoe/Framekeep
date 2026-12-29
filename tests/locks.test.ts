import test from "node:test";
import assert from "node:assert/strict";
import { restore } from "../packages/pixels/src/locks.ts";
import { graph } from "../packages/workspace/src/graph.ts";
const base = {
  width: 2,
  height: 1,
  rgba: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]),
};
const source = { ...base, rgba: Uint8Array.of(9, 8, 7, 0, 1, 2, 3, 255) };
const lock = { source, keep: Uint8Array.of(255, 0) };
test("preserves all four locked bytes and leaves the candidate untouched", () => {
  assert.deepEqual([...restore(base, [lock]).rgba], [9, 8, 7, 0, 5, 6, 7, 8]);
  assert.equal(base.rgba[0], 1);
});
test("top lock wins overlaps", () => {
  assert.deepEqual(
    [...restore(base, [lock, { ...lock, source: base }]).rgba],
    [...base.rgba],
  );
});
test("rejects ambiguous masks and swapped dimensions", () => {
  assert.throws(
    () => restore(base, [{ ...lock, keep: Uint8Array.of(128, 0) }]),
    /binary/,
  );
  assert.throws(
    () =>
      restore(base, [{ ...lock, source: { ...source, width: 1, height: 2 } }]),
    /Misaligned/,
  );
});
test("rejects cycles, duplicate edges and reused revision IDs", () => {
  const a = { id: "a", title: "A", parents: [] };
  for (const nodes of [
    [a, a],
    [{ ...a, parents: ["a"] }],
    [a, { ...a, id: "b", parents: ["a", "a"] }],
  ]) {
    assert.equal(graph.safeParse(nodes).success, false);
  }
});
