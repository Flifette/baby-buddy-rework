import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculateCurrentMilkStock } from "../baby-buddy-dashboard/frontend/src/utils/milkStock.js";
import { feedingPatchPayload, shiftFeedingEndWithStart } from "../baby-buddy-dashboard/frontend/src/utils/feedings.js";
import { localDatetimeToApi } from "../baby-buddy-dashboard/frontend/src/utils/datetime.js";
import { parsePumpingNote, preparePumpingTiming, pumpingPatchPayload } from "../baby-buddy-dashboard/frontend/src/utils/pumping.js";

function inUtc(assertions) {
  const previous = process.env.TZ;
  process.env.TZ = "UTC";
  try {
    assertions();
  } finally {
    if (previous == null) delete process.env.TZ;
    else process.env.TZ = previous;
  }
}

test("le stock actuel reste cumulatif indépendamment de la période affichée", () => {
  const pumping = [{ amount: 100 }, { amount: 80 }, { amount: 58 }];
  const feedings = [
    { type: "breast milk", method: "bottle", amount: 30 },
    { type: "breast milk", method: "left breast", amount: 90 },
    { type: "formula", method: "bottle", amount: 50 },
  ];

  assert.equal(calculateCurrentMilkStock(pumping, feedings), 208);
});

test("modifier uniquement une quantité envoie un PATCH minimal", () => {
  const entry = {
    type: "breast milk",
    method: "bottle",
    amount: 60,
    start: "2026-08-25T14:00:00+02:00",
    end: "2026-08-25T14:20:00+02:00",
    notes: null,
  };

  assert.deepEqual(feedingPatchPayload(entry, {
    type: "breast milk",
    method: "bottle",
    amount: "70",
    start: "2026-08-25T14:00",
    end: "2026-08-25T14:20",
    originalStart: "2026-08-25T14:00",
    originalEnd: "2026-08-25T14:20",
    notes: "",
  }), { amount: 70 });
});

test("une modification des heures continue à être transmise explicitement", () => inUtc(() => {
  const entry = {
    type: "breast milk", method: "bottle", amount: 60, notes: "",
    start: "2026-08-25T14:00:34.120Z", end: "2026-08-25T14:20:14.765Z",
  };
  const patch = feedingPatchPayload(entry, {
    type: "breast milk",
    method: "bottle",
    amount: "60",
    start: "2026-08-25T14:01",
    end: "2026-08-25T14:20",
    originalStart: "2026-08-25T14:00",
    originalEnd: "2026-08-25T14:20",
    notes: "",
  });

  assert.deepEqual(patch, { start: "2026-08-25T14:01:00.000Z" });
}));

test("déplacer le début d’un repas conserve sa durée", () => inUtc(() => {
  const end = shiftFeedingEndWithStart(
    "2026-08-27T15:00",
    "2026-08-27T15:15",
    "2026-08-27T13:00",
  );
  assert.equal(end, "2026-08-27T13:15");

  assert.deepEqual(feedingPatchPayload({
    type: "breast milk",
    method: "bottle",
    amount: 70,
    notes: "",
  }, {
    type: "breast milk",
    method: "bottle",
    amount: "70",
    start: "2026-08-27T13:00",
    end,
    originalStart: "2026-08-27T15:00",
    originalEnd: "2026-08-27T15:15",
    notes: "",
  }), {
    start: "2026-08-27T13:00:00.000Z",
    end: "2026-08-27T13:15:00.000Z",
  });
}));

test("modifier un tirage envoie un PATCH minimal avec des heures absolues", () => {
  const parsed = parsePumpingNote("Sein : Les deux seins");
  assert.deepEqual(parsed, { side: "both", note: "" });

  assert.deepEqual(pumpingPatchPayload({ amount: 100 }, {
    amount: "100",
    side: "both",
    start: "2026-08-27T16:15",
    end: "2026-08-27T16:30",
    originalStart: "2026-08-27T16:30",
    originalEnd: "2026-08-27T16:45",
    notes: "",
    originalSide: "both",
    originalNotes: "",
    serializedNotes: "Sein : Les deux seins",
  }), {
    start: localDatetimeToApi("2026-08-27T16:15"),
    end: localDatetimeToApi("2026-08-27T16:30"),
  });
});

test("un tirage sans durée reste modifiable", () => {
  assert.ok(preparePumpingTiming(null, { start: "2026-08-30T05:06", end: "2026-08-30T05:06" }).dates);
  assert.equal(preparePumpingTiming(null, { start: "2026-08-30T05:07", end: "2026-08-30T05:06" }).error, "form.error.endBeforeStart");
  assert.equal(preparePumpingTiming(null, { start: "date invalide", end: "2026-08-30T05:06" }).error, "form.error.invalidDateTime");

  assert.deepEqual(pumpingPatchPayload({ amount: 140 }, {
    amount: "150",
    side: "both",
    start: "2026-08-30T05:06",
    end: "2026-08-30T05:06",
    originalStart: "2026-08-30T05:06",
    originalEnd: "2026-08-30T05:06",
    notes: "",
    originalSide: "both",
    originalNotes: "",
    serializedNotes: "Sein : Les deux seins",
  }), { amount: 150 });
});

test("tous les formulaires temporels envoient un instant absolu", () => {
  const files = {
    "App.jsx": /resolveActivityDatetime\(value, "start"\)/,
    "components/forms/DiaperForm.jsx": /activityDatePatch\(entry, "time", time, originalTime\)/,
    "components/forms/FeedingForm.jsx": /validateFeedingTiming\(entry, draft, timerId\)/,
    "components/forms/MilkWasteForm.jsx": /resolveActivityDatetime\(time, "time"\)/,
    "components/forms/NoteForm.jsx": /activityDatePatch\(entry, "time", time, originalTime\)/,
    "components/forms/PumpingForm.jsx": /preparePumpingTiming\(entry, draft\)/,
    "components/forms/SleepForm.jsx": /activityRangePatch\(entry, /,
    "components/forms/TummyTimeForm.jsx": /activityRangePatch\(entry, /,
  };
  const sourceRoot = new URL("../baby-buddy-dashboard/frontend/src/", import.meta.url);

  for (const [file, resolver] of Object.entries(files)) {
    const source = readFileSync(new URL(file, sourceRoot), "utf8");
    assert.match(source, resolver);
    if (file.endsWith("/FeedingForm.jsx")) {
      assert.match(source, /Object\.assign\(data, timing\.dates\)/);
    }
    assert.doesNotMatch(source, /\$\{(?:start|end|time|e\.target\.value)\}:00/);
  }
});
