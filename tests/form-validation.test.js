import test from "node:test";
import assert from "node:assert/strict";

import { ApiError } from "../baby-buddy-dashboard/frontend/src/api.js";
import en from "../baby-buddy-dashboard/frontend/src/locales/en.js";
import fr from "../baby-buddy-dashboard/frontend/src/locales/fr.js";
import { apiErrorTranslationKey, feedingApiErrorInfo, findSleepOverlap, findTimeOverlap } from "../baby-buddy-dashboard/frontend/src/utils/formValidation.js";

const entries = [
  { id: 1, start: "2026-08-11T23:11:00+02:00", end: "2026-08-12T00:11:00+02:00", nap: false },
  { id: 2, start: "2026-08-12T10:00:00+02:00", end: "2026-08-12T10:30:00+02:00", nap: true },
];

test("détecte un chevauchement de sommeil traversant minuit", () => {
  assert.equal(findTimeOverlap(entries, "2026-08-11T23:34:00+02:00", "2026-08-12T00:34:00+02:00")?.id, 1);
});

test("distingue une période libre et ignore l’occurrence en cours d’édition", () => {
  assert.equal(findTimeOverlap(entries, "2026-08-12T01:00:00+02:00", "2026-08-12T02:00:00+02:00"), null);
  assert.equal(findTimeOverlap(entries, entries[0].start, entries[0].end, 1), null);
});

test("explique aussi un chevauchement provenant d’un minuteur", () => {
  const timerOverlap = findSleepOverlap(entries, {
    timerId: 61,
    timerStart: "2026-08-12T09:45:00+02:00",
  }, new Date("2026-08-12T10:45:00+02:00"));
  assert.equal(timerOverlap?.id, 2);

  const freeTimer = findSleepOverlap(entries, {
    timerId: 62,
    timerStart: "2026-08-12T11:00:00+02:00",
  }, new Date("2026-08-12T12:00:00+02:00"));
  assert.equal(freeTimer, null);
});

test("classe les erreurs API sans exposer un message serveur non traduit", () => {
  assert.equal(apiErrorTranslationKey(new Error("API error 401")), "form.error.authorization");
  assert.equal(apiErrorTranslationKey(new Error("API error 409: already exists")), "form.error.duplicate");
  assert.equal(apiErrorTranslationKey(new Error("API error 400: required")), "form.error.invalid");
  assert.equal(apiErrorTranslationKey(new TypeError("Failed to fetch")), "form.error.connection");
  assert.equal(apiErrorTranslationKey(new Error("API error 503")), "form.error.server");
});

test("distingue une écriture à vérifier d'une connexion ou d'un délai dépassé", () => {
  assert.equal(apiErrorTranslationKey({ code: "baby_buddy_unconfirmed_write", status: 504 }), "form.error.unconfirmed");
  assert.equal(apiErrorTranslationKey({ code: "request_unconfirmed_write" }), "form.error.unconfirmed");
  assert.equal(apiErrorTranslationKey({ code: "baby_buddy_timeout", status: 504 }), "form.error.timeout");
  assert.equal(apiErrorTranslationKey({ code: "baby_buddy_unavailable", status: 502 }), "form.error.connection");
  assert.equal(apiErrorTranslationKey(new Error("API error 400: Another entry intersects the specified time period.")), "form.error.duplicate");
});

function feedingError(detail, status = 400) {
  return new ApiError(`API error ${status}`, { status, detail: JSON.stringify(detail) });
}

test("distingue le cumul de lait non bu, le biberon perdu et une baisse du volume proposé", () => {
  for (const [code, key] of [
    ["milk_waste_over_capacity", "form.error.milkWasteOverCapacity"],
    ["milk_waste_bottle_unavailable", "form.milkWaste.selectedBottleUnavailable"],
  ]) {
    assert.equal(apiErrorTranslationKey(new ApiError("API error 409", { status: 409, code })), key);
    assert.ok(fr[key] && en[key]);
  }
  const info = feedingApiErrorInfo(new ApiError("API error 422", { status: 422, code: "feeding_below_waste" }));
  assert.deepEqual(info, { key: "form.error.feedingBelowWaste", fields: ["amount"], status: 422 });
  assert.ok(fr[info.key] && en[info.key]);
});

test("classe une date future de repas dans les réponses structurées de Baby Buddy", () => {
  for (const message of [
    "Date/time can not be in the future.",
    "La date / heure ne peut pas être dans le futur.",
    "Data/hora não podem ser no futuro.",
  ]) {
    assert.deepEqual(feedingApiErrorInfo(feedingError({ start: [message] })), {
      key: "form.error.feedingFuture", fields: ["start"], status: 400,
    });
  }
  assert.deepEqual(feedingApiErrorInfo(feedingError({ end: [{ code: "time_invalid" }] })), {
    key: "form.error.feedingFuture", fields: ["end"], status: 400,
  });
  assert.deepEqual(feedingApiErrorInfo(feedingError({ non_field_errors: ["Date/time can not be in the future."] })), {
    key: "form.error.feedingFuture", fields: [], status: 400,
  });
  assert.deepEqual(feedingApiErrorInfo(feedingError({ non_field_errors: ["End time can not be in the future."] })), {
    key: "form.error.feedingFuture", fields: ["end"], status: 400,
  });
});

test("distingue l’ordre, la durée et les chevauchements sans restituer le lien ni les dates", () => {
  const cases = [
    ["form.error.endBeforeStart", [
      "Start time must come before end time.",
      "L’heure de début doit arriver avant l’heure de fin.",
      "Hora de início deve ser antes da hora do final.",
    ]],
    ["form.error.feedingDuration", ["Duration too long.", "Durée trop longue.", "Duração muito longa."]],
    ["form.error.feedingOverlap", [
      'Another entry intersects the specified time period. Conflicting entry: <a href="/private/123">2026-10-25 01:30</a>',
      "Une autre entrée coupe la période spécifiée.",
      "Outra entrada cruza o período de tempo especificado.",
    ]],
  ];
  for (const [key, messages] of cases) {
    for (const message of messages) {
      assert.deepEqual(feedingApiErrorInfo(feedingError({ non_field_errors: [message] })), {
        key, fields: ["start", "end"], status: 400,
      });
    }
  }
  assert.deepEqual(feedingApiErrorInfo(feedingError({ detail: { code: "period_intersection" } }, 409)), {
    key: "form.error.feedingOverlap", fields: ["start", "end"], status: 409,
  });
});

test("signale seulement les champs de repas connus et ignore les valeurs privées", () => {
  assert.deepEqual(feedingApiErrorInfo(feedingError({ amount: ["A valid number is required: 101"], notes: ["private"] })), {
    key: "form.error.feedingAmount", fields: ["amount"], status: 400,
  });
  assert.deepEqual(feedingApiErrorInfo(feedingError({ end: ["Invalid datetime"] })), {
    key: "form.error.invalidDateTime", fields: ["end"], status: 400,
  });
  assert.deepEqual(feedingApiErrorInfo(feedingError({ method: ["Invalid"], type: ["Invalid"], notes: ["text"] })), {
    key: "form.error.invalid", fields: ["type", "method"], status: 400,
  });
  assert.deepEqual(feedingApiErrorInfo(feedingError({ timer: ["Invalid ID: 123"] })), {
    key: "form.error.feedingTimer", fields: ["timer"], status: 400,
  });
  assert.deepEqual(feedingApiErrorInfo(feedingError({ child: ["Unknown ID: 123"] })), {
    key: "form.error.feedingChild", fields: ["child"], status: 400,
  });
  assert.deepEqual(feedingApiErrorInfo(feedingError({
    notes: ["Another entry intersects the specified time period. Private note"],
    "private-field-token-abc": ["secret"], authentication: ["Token example"],
  })), {
    key: "form.error.feedingInvalid", fields: [], status: 400,
  });
});

test("distingue un refus générique d’une écriture réseau incertaine", () => {
  assert.deepEqual(feedingApiErrorInfo(new Error("API error 400")), {
    key: "form.error.feedingInvalid", fields: [], status: 400,
  });
  assert.deepEqual(feedingApiErrorInfo(feedingError({ detail: "Opaque error" }, 409)), {
    key: "form.error.duplicate", fields: [], status: 409,
  });
  assert.deepEqual(feedingApiErrorInfo(new ApiError("API error 504", {
    status: 504, code: "request_unconfirmed_write", uncertain: true, detail: '{"amount":["private"]}',
  })), {
    key: "form.error.unconfirmed", fields: [], status: 504,
  });
  assert.deepEqual(feedingApiErrorInfo(new TypeError("Failed to fetch")), {
    key: "form.error.connection", fields: [], status: null,
  });
});

test("un minuteur disparu est distingué des autres erreurs de sauvegarde", () => {
  for (const reason of [
    'Invalid pk "123" - object does not exist.',
    "L'objet n'existe plus.",
    { code: "does_not_exist" },
  ]) {
    const error = feedingError({ timer: [reason] });
    assert.equal(apiErrorTranslationKey(error), "form.error.timerStopped");
    assert.deepEqual(feedingApiErrorInfo(error), {
      key: "form.error.timerStopped", fields: ["timer"], status: 400,
    });
  }
  assert.notEqual(apiErrorTranslationKey(feedingError({ notes: ["timer does not exist"] })), "form.error.timerStopped");
  assert.equal(apiErrorTranslationKey(feedingError({ timer: ["does not exist"] }, 403)), "form.error.authorization");
  assert.equal(apiErrorTranslationKey({
    ...feedingError({ timer: ["does not exist"] }), uncertain: true, code: "request_unconfirmed_write",
  }), "form.error.unconfirmed");
});

test("les nouvelles erreurs de repas et leurs diagnostics sont traduits", () => {
  for (const key of [
    "form.error.invalidDateTime", "form.error.nonexistentLocalTime", "form.error.ambiguousLocalTime",
    "form.error.feedingFuture", "form.error.feedingOverlap", "form.error.feedingDuration",
    "form.error.feedingAmount", "form.error.feedingInvalid", "form.error.feedingTimer", "form.error.feedingChild",
    ...["title", "copy", "copied", "copyUnavailable", "status", "fields", "reason", "child", "timer",
      "operation", "operation.create", "operation.edit", "operation.timer", "operation.delete",
      "stage", "stage.form", "stage.request", "offset", "submitted", "stored"]
      .map((key) => `form.feeding.diagnostics.${key}`),
  ]) {
    assert.equal(typeof en[key], "string", key);
    assert.equal(typeof fr[key], "string", key);
    assert.notEqual(en[key], fr[key], key);
  }
});
