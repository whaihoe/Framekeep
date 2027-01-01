import {
  emptyBrief,
  shotDirection,
  appleEnabled,
} from "../packages/storage/src/mockup.ts";
import {
  saveBrief,
  projectBrief,
} from "../packages/storage/src/projectBrief.ts";
import { openProject } from "../packages/storage/src/project.ts";
import { queueBrief } from "../packages/storage/src/briefs.ts";
import test from "node:test";
import assert from "node:assert/strict";
test("Folder preferences stay isolated and earlier job directions cannot drift", (t) => {
  const a = openProject(":memory:"),
    b = openProject(":memory:");
  t.after(() => {
    a.close();
    b.close();
  });
  const p = saveBrief(a, {
    ...emptyBrief,
    hardware: "apple",
    notes: "Soft green",
    series: true,
  });
  assert.deepEqual(projectBrief(b), emptyBrief);
  assert.throws(() => saveBrief(a, emptyBrief), /changed elsewhere/);
  const brief = { prompt: "Phone mockup", references: [], parent: "" };
  const id = queueBrief(a, brief).request;
  assert.equal(queueBrief(a, brief).request, id);
  saveBrief(a, { ...p, hardware: "neutral", notes: "Hard blue" });
  assert.notEqual(queueBrief(a, brief).request, id);
  const old = JSON.parse(
    String(
      a.prepare("SELECT command FROM job WHERE request_id=?").get(id)?.command,
    ),
  );
  assert.match(old.artDirection.direction, /Soft green/);
  assert.match(old.artDirection.direction, /Dynamic Island/);
  assert.doesNotMatch(old.artDirection.direction, /Hard blue/);
});
test("Device rules apply only to matching scenes and respect explicit alternatives", () => {
  const p = { ...emptyBrief, hardware: "apple" as const };
  const rule = (prompt: string) => shotDirection(p, prompt, []).direction;
  assert.match(rule("tablet mockup"), /iPad Pro/);
  assert.doesNotMatch(rule("tablet mockup"), /Island/);
  assert.match(rule("laptop mockup"), /MacBook/);
  assert.match(rule("monitor mockup"), /Studio Display/);
  assert.match(rule("phone and tablet mockup"), /Dynamic Island/);
  assert.equal(rule("Photo taken with a phone"), "");
  assert.equal(rule("a bowl of apples"), "");
  assert.doesNotMatch(rule("CRT monitor mockup"), /Studio Display/);
  assert.doesNotMatch(rule("Android phone mockup"), /Island|iPhone/);
  assert.ok(appleEnabled({ ...emptyBrief, notes: "All Apple mockups" }));
  assert.ok(!appleEnabled({ ...emptyBrief, notes: "Avoid Apple mockups" }));
});

test("A tall local Screen can drive an Apple phone brief without exposing pixels", () => {
  const p = { ...emptyBrief, hardware: "apple" as const };
  const screen = { role: "Screen", note: "", width: 390, height: 844 };
  const auto = shotDirection(p, "Use this screen", [screen]);
  assert.deepEqual(auto.devices, ["iPhone"]);
  assert.match(auto.direction, /Dynamic Island/);
  const monitor = shotDirection(p, "monitor mockup", [
    { ...screen, width: 390, height: 480 },
  ]);
  assert.deepEqual(monitor.devices, ["Studio Display"]);
  assert.match(monitor.checks.join(" "), /recapture/);
  assert.doesNotMatch(
    shotDirection(p, "Use this screen", [{ ...screen, height: 5000 }])
      .direction,
    /Dynamic Island/,
  );
});
