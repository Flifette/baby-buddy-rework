import assert from "node:assert/strict";
import test from "node:test";
import { milkWastePatchPayload, newMilkWasteRequestId } from "../baby-buddy-dashboard/frontend/src/utils/milkWastePayload.js";

const original = { amount: "20", time: "2026-12-05T05:30", note: "Original", link: "42" };
const draft = { ...original, effectiveTime: "2026-12-05T04:30:19.125Z" };

test("each new uneaten milk form can use a separate opaque request ID", () => {
  const first = newMilkWasteRequestId();
  assert.match(first, /^[0-9a-f]{32}$/);
  assert.notEqual(newMilkWasteRequestId(), first);
  assert.deepEqual(milkWastePatchPayload(original, { ...draft, request_id: first }), {});
});

test("stale editors send only their own field changes", () => {
  const amountPatch = milkWastePatchPayload(original, { ...draft, amount: "30" });
  const notePatch = milkWastePatchPayload(original, { ...draft, note: " New note " });
  assert.deepEqual(amountPatch, { amount: 30 });
  assert.deepEqual(notePatch, { note: "New note" });
  assert.deepEqual({ ...draft, ...amountPatch, ...notePatch }, { ...draft, amount: 30, note: "New note" });
});

test("does not resend an unchanged field even if the API timestamp has more precision", () => {
  assert.deepEqual(milkWastePatchPayload(original, { ...draft, amount: "20.0", note: " Original " }), {});
  assert.deepEqual(milkWastePatchPayload(original, { ...draft, time: "2026-12-05T06:00", effectiveTime: "2026-12-05T05:00:00.000Z" }), {
    time: "2026-12-05T05:00:00.000Z",
  });
});

test("preserves an unchanged legacy link, but sends explicit link and note clears", () => {
  const legacy = { ...original, link: "legacy" };
  assert.deepEqual(milkWastePatchPayload(legacy, { ...draft, link: "legacy", note: "Updated" }), { note: "Updated" });
  assert.deepEqual(milkWastePatchPayload(original, { ...draft, link: "", note: " " }), { feeding_id: null, note: "" });
  assert.deepEqual(milkWastePatchPayload(legacy, draft), { feeding_id: 42 });
});
