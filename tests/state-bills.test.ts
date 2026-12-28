import assert from "node:assert/strict";
import { test } from "node:test";
import { indexStateBills } from "../lib/state-bills";

test("future-dated LegiScan actions are separate from reported actions until the next check", () => {
  const snapshot = {
    checkedAt: "2026-12-28",
    sessions: [{ id: "1" }],
    records: ["2027-02-01", "2027-01-06", "2026-12-24", null, "2026-12-28"].map(lastActionDate => ({
      sessionId: "1", status: "Introduced", lastActionDate,
    })),
  };
  const results = indexStateBills(snapshot);
  assert.deepEqual(results.map(r => r.lastActionDate), ["2026-12-28", "2026-12-24", null, "2027-01-06", "2027-02-01"]);
  assert.deepEqual(results.filter(r => r.future).map(r => r.displayStatus), ["Future-dated", "Future-dated"]);
  assert.equal(results.filter(r => r.displayStatus === "Introduced").length, 3);
  assert.ok(results.every(r => r.status === "Introduced"));
  assert.equal(snapshot.records[0].lastActionDate, "2027-02-01");
  assert.equal(indexStateBills({ ...snapshot, checkedAt: "2027-01-06" }).filter(r => r.future).length, 1);
});

test("archived measures use their own check dates", () => {
  const [live, archive] = indexStateBills({
    checkedAt: "2027-01-11",
    sessions: [{ id: "1", archivedCheckedAt: "2026-12-28" }, { id: "2" }],
    records: ["1", "2"].map(sessionId => ({ sessionId, status: "Passed", lastActionDate: "2026-12-29" })),
  });
  assert.equal(live.displayStatus, "Passed");
  assert.equal(live.archivedCheckedAt, undefined);
  assert.equal(archive.displayStatus, "Future-dated");
  assert.equal(archive.archivedCheckedAt, "2026-12-28");
});
