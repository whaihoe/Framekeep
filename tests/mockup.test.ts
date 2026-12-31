import test from "node:test";
import assert from "node:assert/strict";
import { mockupDirection } from "../packages/storage/src/mockup.ts";

test("phone mockups reserve a continuous screen and uniform edges", () => {
  for (const brief of [
    mockupDirection("iPhone mockup", []),
    mockupDirection("Place @1", [{ role: "Screen", note: "iPhone" }]),
  ]) {
    assert.match(brief, /Top and bottom must match/);
    assert.match(brief, /Dynamic Island/);
    assert.match(brief, /behind the status area/);
  }
  assert.doesNotMatch(mockupDirection("tablet mockup", []), /Island/);
  assert.equal(mockupDirection("photo taken with a phone", []), "");
});
