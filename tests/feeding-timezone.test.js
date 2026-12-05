import test from "node:test";
import assert from "node:assert/strict";
import { feedingDiagnosticContext } from "../baby-buddy-dashboard/frontend/src/utils/feedingDiagnostics.js";
import {
  feedingPatchPayload, shiftFeedingEndExactly, toFeedingLocalDatetime, validateFeedingTiming,
} from "../baby-buddy-dashboard/frontend/src/utils/feedings.js";

function inTimezone(timezone, assertions) {
  const previous = process.env.TZ;
  process.env.TZ = timezone;
  try {
    assertions();
  } finally {
    if (previous == null) delete process.env.TZ;
    else process.env.TZ = previous;
  }
}

test("les détails ne gardent que les décalages aux instants du repas et jamais les valeurs du formulaire", () => {
  const entry = { start: "2026-10-25T00:55:12.123Z", id: 21, notes: "PRIVATE_NOTE" };
  const payload = { end: "2026-10-25T01:15:00Z", amount: 99 };
  inTimezone("Europe/Paris", () => {
    assert.deepEqual(feedingDiagnosticContext("edit", "request", { payload, entry }), {
      operation: "edit", stage: "request",
      offsets: [
        { field: "start", offset: "UTC+02:00", source: "stored" },
        { field: "end", offset: "UTC+01:00", source: "submitted" },
      ],
    });
  });
  inTimezone("Asia/Kolkata", () => {
    assert.equal(feedingDiagnosticContext("edit", "request", { payload, entry }).offsets[0].offset, "UTC+05:30");
  });
  inTimezone("America/Sao_Paulo", () => {
    assert.equal(feedingDiagnosticContext("edit", "request", { payload, entry }).offsets[1].offset, "UTC-03:00");
  });
  assert.deepEqual(feedingDiagnosticContext("create", "request", { payload: { start: "2026-10-25T00:55" } }).offsets, []);
  assert.deepEqual(feedingDiagnosticContext("create", "form", { payload }).offsets, []);
  assert.deepEqual(feedingDiagnosticContext("timer", "request", { payload }).offsets, []);
});

function draftFor(entry, updates) {
  const originalStart = toFeedingLocalDatetime(new Date(entry.start));
  const originalEnd = toFeedingLocalDatetime(new Date(entry.end));
  return { ...entry, originalStart, originalEnd, start: originalStart, end: originalEnd, ...updates };
}

const feeding = { type: "breast milk", method: "bottle", amount: 60, notes: "" };
const utcExpected = [
  ["UTC", "09:35", "09:45", "06:50", "07:00", "09:49"],
  ["Europe/Paris", "08:35", "08:45", "05:50", "06:00", "08:49"],
  ["America/Sao_Paulo", "12:35", "12:45", "09:50", "10:00", "12:49"],
  ["America/New_York", "14:35", "14:45", "11:50", "12:00", "14:49"],
  ["Asia/Kolkata", "04:05", "04:15", "01:20", "01:30", "04:19"],
];
const local = (clock) => "2026-12-04T" + clock;
const utc = (clock) => local(clock) + ":00.000Z";

for (const [timezone, start15, end15, start3h, end3h, editedEnd] of utcExpected) {
  test("biberons passés et PATCH minimal en " + timezone, () => inTimezone(timezone, () => {
    assert.deepEqual(validateFeedingTiming(null, { start: local("09:35"), end: local("09:45") }), {
      dates: { start: utc(start15), end: utc(end15) },
    });
    assert.deepEqual(validateFeedingTiming(null, { start: local("06:50"), end: local("07:00") }), {
      dates: { start: utc(start3h), end: utc(end3h) },
    });
    const entry = { ...feeding, start: local(start15) + ":42.978Z", end: local(end15) + ":35.483Z" };
    assert.deepEqual(feedingPatchPayload(entry, draftFor(entry, { end: local("09:49") })), { end: utc(editedEnd) });
    assert.deepEqual(feedingPatchPayload(entry, draftFor(entry, { amount: "65" })), { amount: 65 });
  }));
}

test("une quantité ou une note reste modifiable dans une même minute", () => inTimezone("Europe/Paris", () => {
  const entry = { ...feeding, start: "2026-12-04T08:00:10.123Z", end: "2026-12-04T08:00:47.456Z" };
  const draft = draftFor(entry, { amount: "75", notes: "ok" });
  assert.equal(draft.start, draft.end);
  assert.deepEqual(validateFeedingTiming(entry, draft), { dates: {} });
  assert.deepEqual(feedingPatchPayload(entry, draft), { amount: 75, notes: "ok" });
}));

test("un déplacement conserve la durée à la milliseconde même si l’entrée dure moins d’une minute", () => inTimezone("UTC", () => {
  const entry = { ...feeding, start: "2026-12-04T14:00:59.500Z", end: "2026-12-04T14:01:00.523Z" };
  const start = local("12:40");
  const shiftedEnd = shiftFeedingEndExactly(entry, start);
  assert.deepEqual(shiftedEnd, { forStart: start, local: start, instant: "2026-12-04T12:40:01.023Z" });
  const patch = feedingPatchPayload(entry, draftFor(entry, { start, end: shiftedEnd.local, shiftedEnd }));
  assert.deepEqual(patch, { start: "2026-12-04T12:40:00.000Z", end: "2026-12-04T12:40:01.023Z" });
  assert.equal(Date.parse(patch.end) - Date.parse(patch.start), 1023);
}));

test("une fin saisie manuellement remplace la fin calculée", () => inTimezone("UTC", () => {
  const entry = { ...feeding, start: "2026-12-04T14:00:59.500Z", end: "2026-12-04T14:01:00.523Z" };
  const start = local("12:40");
  const shiftedEnd = shiftFeedingEndExactly(entry, start);
  assert.deepEqual(feedingPatchPayload(entry, draftFor(entry, { start, end: local("12:44"), shiftedEnd })), {
    start: "2026-12-04T12:40:00.000Z", end: "2026-12-04T12:44:00.000Z",
  });
}));

test("la fin modifiée est comparée à l’instant original non arrondi", () => inTimezone("UTC", () => {
  const entry = { ...feeding, start: "2026-12-04T09:00:10.123Z", end: "2026-12-04T09:01:15.456Z" };
  const draft = draftFor(entry, { end: local("09:00") });
  assert.deepEqual(validateFeedingTiming(entry, draft), { error: "form.error.endBeforeStart", field: "end" });
  assert.throws(() => feedingPatchPayload(entry, draft), /form\.error\.endBeforeStart/);
}));

test("minuit en heure locale peut rester dans le même jour UTC", () => inTimezone("Asia/Kolkata", () => {
  assert.deepEqual(validateFeedingTiming(null, { start: local("23:55"), end: "2026-12-05T00:08" }), {
    dates: { start: "2026-12-04T18:25:00.000Z", end: "2026-12-04T18:38:00.000Z" },
  });
}));

test("une heure inexistante, ambiguë ou invalide n’est pas transformée silencieusement", () => inTimezone("America/New_York", () => {
  assert.deepEqual(validateFeedingTiming(null, { start: "2026-03-08T02:15", end: "2026-03-08T03:45" }), {
    error: "form.error.nonexistentLocalTime", field: "start",
  });
  assert.deepEqual(validateFeedingTiming(null, { start: "2026-11-01T00:45", end: "2026-11-01T01:15" }), {
    error: "form.error.ambiguousLocalTime", field: "end",
  });
  for (const invalid of ["", "2026-02-29T10:00", "2026-01-01T24:00", "2026-01-01T10:00Z"]) {
    assert.deepEqual(validateFeedingTiming(null, { start: invalid, end: "2026-11-01T02:30" }), {
      error: "form.error.invalidDateTime", field: "start",
    });
  }
}));

test("le changement d’heure de 30 minutes est traité sans supposer un décalage d’une heure", () => inTimezone("Australia/Lord_Howe", () => {
  assert.deepEqual(validateFeedingTiming(null, { start: "2026-04-05T01:15", end: "2026-04-05T01:45" }), {
    error: "form.error.ambiguousLocalTime", field: "end",
  });
  assert.deepEqual(validateFeedingTiming(null, { start: "2026-10-04T02:15", end: "2026-10-04T03:00" }), {
    error: "form.error.nonexistentLocalTime", field: "start",
  });
}));

test("le début original dans l’heure répétée n’est jamais réinterprété pendant un PATCH", () => inTimezone("America/New_York", () => {
  const entry = { ...feeding, start: "2026-11-01T06:10:20.501Z", end: "2026-11-01T06:30:45.123Z" };
  assert.deepEqual(feedingPatchPayload(entry, draftFor(entry, { amount: "61" })), { amount: 61 });
  assert.deepEqual(validateFeedingTiming(entry, draftFor(entry, { end: "2026-11-01T01:20" })), {
    error: "form.error.ambiguousLocalTime", field: "end",
  });
  assert.deepEqual(feedingPatchPayload(entry, draftFor(entry, { end: "2026-11-01T02:10" })), {
    end: "2026-11-01T07:10:00.000Z",
  });
}));

test("une fin calculée comme durée absolue traverse correctement l’heure répétée", () => inTimezone("America/New_York", () => {
  const entry = { ...feeding, start: "2026-11-01T03:10:00.000Z", end: "2026-11-01T04:30:00.000Z" };
  const start = "2026-11-01T00:50";
  const shiftedEnd = shiftFeedingEndExactly(entry, start);
  assert.deepEqual(shiftedEnd, { forStart: start, local: "2026-11-01T01:10", instant: "2026-11-01T06:10:00.000Z" });
  assert.deepEqual(feedingPatchPayload(entry, draftFor(entry, { start, end: shiftedEnd.local, shiftedEnd })), {
    start: "2026-11-01T04:50:00.000Z", end: "2026-11-01T06:10:00.000Z",
  });
}));

test("la création depuis un minuteur n’ajoute pas de dates au POST", () => {
  assert.deepEqual(validateFeedingTiming(null, {}, 42), { dates: {} });
});
