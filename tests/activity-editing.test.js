import test from "node:test";
import assert from "node:assert/strict";
import {
  activityDatePatch, activityRangePatch, activityTextPatch, measurementDateInput, measurementInputLimits,
  measurementPatch, resolveActivityDatetime, shiftActivityEndExactly,
} from "../baby-buddy-dashboard/frontend/src/utils/activityEditing.js";
import { preparePumpingTiming, pumpingPatchPayload } from "../baby-buddy-dashboard/frontend/src/utils/pumping.js";

function inTimezone(timezone, assertions) {
  const previous = process.env.TZ;
  process.env.TZ = timezone;
  try { assertions(); }
  finally {
    if (previous == null) delete process.env.TZ;
    else process.env.TZ = previous;
  }
}

test("les notes d’une occurrence de moins d’une minute se modifient sans réécrire ses horaires", () => {
  const entry = Object.freeze({ start: "2026-08-30T03:06:10.123456Z", end: "2026-08-30T03:06:40.987654Z", notes: "ancienne note", milestone: "un jalon" });
  const input = "2026-08-30T05:06";
  const { dates, effective } = activityRangePatch(entry, { start: input, end: input, originalStart: input, originalEnd: input });
  assert.deepEqual(effective, { start: entry.start, end: entry.end });
  assert.deepEqual({ ...dates, ...activityTextPatch(entry, "notes", "") }, { notes: "" });
  assert.deepEqual({ ...dates, ...activityTextPatch(entry, "milestone", "  nouveau jalon  ") }, { milestone: "nouveau jalon" });
  assert.deepEqual(activityTextPatch(entry, "notes", "  ancienne note  "), {});
});

test("changements et notes gardent l'instant d’origine si seule la saisie de texte a changé", () => inTimezone("Europe/Paris", () => {
  const entry = { time: "2026-08-30T03:06:45.123456Z", note: "note originale", notes: "note de change" };
  const original = "2026-08-30T05:06";
  const { dates } = activityDatePatch(entry, "time", original, original);
  assert.deepEqual({ ...dates, ...activityTextPatch(entry, "notes", "") }, { notes: "" });
  assert.deepEqual({ ...dates, ...activityTextPatch(entry, "note", "corrigée") }, { note: "corrigée" });
  assert.deepEqual(activityDatePatch(entry, "time", "2026-08-30T05:08", original), { dates: { time: "2026-08-30T03:08:00.000Z" } });
}));

test("une modification de tirage compare la fin au début exact, même sous la milliseconde", () => inTimezone("Europe/Paris", () => {
  const entry = { start: "2026-08-30T03:06:00.000001Z", end: "2026-08-30T03:07:45Z", amount: 140 };
  const draft = { start: "2026-08-30T05:06", end: "2026-08-30T05:06", originalStart: "2026-08-30T05:06", originalEnd: "2026-08-30T05:07" };
  assert.deepEqual(preparePumpingTiming(entry, draft), { error: "form.error.endBeforeStart", field: "end" });
  const exact = { ...entry, start: "2026-08-30T05:06:00+02:00" };
  assert.deepEqual(preparePumpingTiming(exact, draft).dates, { end: "2026-08-30T03:06:00.000Z" });
  assert.equal(activityRangePatch(exact, draft).error, "form.error.endBeforeStart");
}));

test("déplacer un tirage conserve sa durée exacte même en traversant minuit", () => inTimezone("Europe/Paris", () => {
  const entry = { start: "2026-08-30T03:06:10.123456Z", end: "2026-08-30T03:06:59.987654Z", amount: 140 };
  const next = "2026-08-30T23:59";
  const shiftedEnd = shiftActivityEndExactly(entry, next, { allowEqual: true });
  assert.deepEqual(shiftedEnd, { forStart: next, local: "2026-08-30T23:59", instant: "2026-08-30T21:59:49.864198Z" });
  const dates = pumpingPatchPayload(entry, {
    start: next, end: shiftedEnd.local, originalStart: "2026-08-30T05:06", originalEnd: "2026-08-30T05:06", shiftedEnd,
    amount: "140", side: "both", originalSide: "both", notes: "", originalNotes: "",
  });
  assert.deepEqual(dates, { start: "2026-08-30T21:59:00.000Z", end: "2026-08-30T21:59:49.864198Z" });

  const crossing = { ...entry, end: "2026-08-30T03:08:10.123456Z" };
  assert.deepEqual(shiftActivityEndExactly(crossing, next), { forStart: next, local: "2026-08-31T00:01", instant: "2026-08-30T22:01:00.000Z" });
}));

test("les nouveaux horaires invalides ou ambigus se bloquent sans revalider un ancien horaire intact", () => inTimezone("Europe/Paris", () => {
  assert.deepEqual(resolveActivityDatetime("2026-03-29T02:30", "start"), { error: "form.error.nonexistentLocalTime", field: "start" });
  assert.deepEqual(resolveActivityDatetime("2026-10-25T02:30"), { error: "form.error.ambiguousLocalTime", field: "time" });
  assert.deepEqual(resolveActivityDatetime("2026-02-30T12:15"), { error: "form.error.invalidDateTime", field: "time" });
  assert.deepEqual(activityDatePatch({ time: "2026-10-25T01:30:45.987654Z" }, "time", "2026-10-25T02:30", "2026-10-25T02:30"), { dates: {} });
  assert.deepEqual(resolveActivityDatetime("2026-10-25T03:20", "start"), { value: "2026-10-25T02:20:00.000Z" });
}));

test("un nouvel horaire garde un décalage d'une demi-heure", () => inTimezone("Asia/Kolkata", () => {
  assert.deepEqual(resolveActivityDatetime("2026-08-30T05:06"), { value: "2026-08-29T23:36:00.000Z" });
}));

test("les mesures datées ne changent pas de jour dans un fuseau à l'ouest d'UTC", () => inTimezone("America/Sao_Paulo", () => {
  const entry = { weight: 10.01625, date: "2026-10-08" };
  assert.equal(measurementDateInput(entry.date), "2026-10-08");
  assert.equal(measurementDateInput(undefined, new Date("2026-10-08T01:00Z")), "2026-10-07");
  assert.deepEqual(measurementPatch(entry, "weight", "10.40", entry.date), { data: { weight: 10.4 } });
  assert.deepEqual(measurementPatch(entry, "weight", "10.01625", "2026-10-09"), { data: { date: "2026-10-09" } });
  assert.deepEqual(measurementPatch(entry, "weight", "10.01625", entry.date), { data: {} });
  assert.deepEqual(measurementPatch(entry, "weight", "10.01625", "2026-02-29"), { error: "form.validation.invalid", field: "date" });
  assert.deepEqual(measurementPatch(undefined, "height", "49.5", "2024-02-29"), { data: { height: 49.5, date: "2024-02-29" } });
}));

test("la température n’envoie pas d’horodatage et les valeurs importées restent éditables séparément", () => {
  const temperature = { temperature: 36.625, time: "2026-08-30T03:06:45.123456Z" };
  assert.deepEqual(measurementPatch(temperature, "temperature", "36.625"), { data: {} });
  assert.deepEqual(measurementPatch(temperature, "temperature", "36.8"), { data: { temperature: 36.8 } });
  const limits = { min: "30", max: "45", step: "0.1" };
  assert.deepEqual(measurementInputLimits(temperature, "temperature", "36.625", limits), { ...limits, step: "any" });
  assert.deepEqual(measurementInputLimits(temperature, "temperature", "36.626", limits), limits);
  assert.deepEqual(measurementInputLimits({ height: 203.47 }, "height", "203.47", { min: "0.1", max: "200", step: "0.1" }), { min: "0.1", max: undefined, step: "any" });
  assert.deepEqual(measurementPatch(temperature, "temperature", ""), { error: "form.validation.invalid", field: "temperature" });
});
