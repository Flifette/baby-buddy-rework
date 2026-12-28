import { test } from "node:test";
import assert from "node:assert/strict";
import { activityAvailability, activityMessageKey, canShowActivityValue } from "../baby-buddy-dashboard/frontend/src/utils/activityAvailability.js";

test("a first pending or failed read is not a known empty collection", () => {
  for (const [result, reason] of [[activityAvailability(false, false), "loading"], [activityAvailability(false, true), "unavailable"]]) {
    assert.equal(result, reason);
    assert.equal(canShowActivityValue(result), false);
    assert.notEqual(activityMessageKey(result, "no activity"), "no activity");
  }
});

test("a successful empty read counts as data; a refresh failure keeps the last value", () => {
  assert.equal(activityAvailability(true, false), "ready");
  assert.equal(activityAvailability(true, true), "stale");
  assert.equal(canShowActivityValue("stale"), true);
  assert.equal(activityMessageKey("ready", "no activity"), "no activity");
});
