import { test } from "node:test";
import assert from "node:assert/strict";
import {
  connectGuides,
  directed,
  normalizeMentions,
} from "../apps/web/src/quickBrief.ts";
test("Canvas directions follow stable slots across unlink and reconnect", () => {
  const refs = connectGuides([], ["a", "b", "a", "c"]);
  const prompt = "@image one background @image 2 monitor @image3 lighting";
  assert.equal(
    normalizeMentions(prompt),
    "@1 background @2 monitor @3 lighting",
  );
  assert.deepEqual(
    directed(refs, prompt).map((r) => r.note),
    ["background", "monitor", "lighting"],
  );
  const swapped = connectGuides(
    refs.filter((r) => r.slot !== 2),
    ["d"],
  );
  assert.deepEqual(
    swapped.map((r) => r.slot),
    [1, 3, 2],
  );
  assert.equal(directed(swapped, "@2 silver @2 matte")[2].note, "silver matte");
});
