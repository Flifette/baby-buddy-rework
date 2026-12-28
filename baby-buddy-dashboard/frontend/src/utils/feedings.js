import {
  formatLocalDatetimeInput, INVALID_DATETIME as INVALID_DATE,
  selectedDatetimeInstant as selectedFeedingInstant,
  storedDatetimeInstant as storedFeedingInstant,
} from "./datetime.js";

const DIRECT_BREASTFEEDING_METHODS = new Set([
  "left breast",
  "right breast",
  "both breasts",
]);

export function isDirectBreastfeeding(feedingOrMethod) {
  const method = typeof feedingOrMethod === "string"
    ? feedingOrMethod
    : feedingOrMethod?.method;
  return DIRECT_BREASTFEEDING_METHODS.has(method);
}

export function measurableFeedingAmount(feeding) {
  if (isDirectBreastfeeding(feeding)) return 0;
  return Number(feeding?.amount || 0);
}

export function feedingAmountForPayload(method, amount) {
  if (isDirectBreastfeeding(method)) return null;
  return Number(amount);
}

function toLocalDatetime(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function shiftFeedingEndWithStart(originalStart, originalEnd, nextStart) {
  const duration = new Date(originalEnd).getTime() - new Date(originalStart).getTime();
  const nextStartDate = new Date(nextStart);
  if (!Number.isFinite(duration) || duration < 0 || Number.isNaN(nextStartDate.getTime())) return originalEnd;
  return toLocalDatetime(new Date(nextStartDate.getTime() + duration));
}

export const toFeedingLocalDatetime = formatLocalDatetimeInput;

export function shiftFeedingEndExactly(entry, nextStart) {
  const originalStart = storedFeedingInstant(entry?.start);
  const originalEnd = storedFeedingInstant(entry?.end);
  const { date } = selectedFeedingInstant(nextStart);
  if (!date || !originalStart || !originalEnd || originalEnd <= originalStart) return null;
  const end = new Date(date.getTime() + originalEnd.getTime() - originalStart.getTime());
  if (!Number.isFinite(end.getTime())) return null;
  return { forStart: nextStart, local: toFeedingLocalDatetime(end), instant: end.toISOString() };
}

export function validateFeedingTiming(entry, draft, timerId) {
  if (!entry && timerId) return { dates: {} };
  const startChanged = !entry || draft.start !== draft.originalStart;
  const shiftedEnd = entry && startChanged &&
    draft.shiftedEnd?.forStart === draft.start && draft.shiftedEnd?.local === draft.end
    ? draft.shiftedEnd
    : null;
  const endChanged = !entry || Boolean(shiftedEnd) || draft.end !== draft.originalEnd;
  if (!startChanged && !endChanged) return { dates: {} };

  const start = startChanged ? selectedFeedingInstant(draft.start) : { date: storedFeedingInstant(entry.start) };
  if (!start.date) return { error: start.error || INVALID_DATE, field: "start" };
  const end = shiftedEnd ? { date: storedFeedingInstant(shiftedEnd.instant) }
    : endChanged ? selectedFeedingInstant(draft.end) : { date: storedFeedingInstant(entry.end) };
  if (!end.date) return { error: end.error || INVALID_DATE, field: "end" };
  if (end.date <= start.date) {
    return { error: "form.error.endBeforeStart", field: endChanged ? "end" : "start" };
  }

  const dates = {};
  if (startChanged) dates.start = start.date.toISOString();
  if (endChanged) dates.end = end.date.toISOString();
  return { dates };
}

export function feedingPatchPayload(entry, draft, timing = validateFeedingTiming(entry, draft)) {
  if (timing.error) throw new RangeError(timing.error);
  const patch = { ...timing.dates };

  if (draft.type !== entry.type) patch.type = draft.type;
  if (draft.method !== entry.method) patch.method = draft.method;

  const nextAmount = feedingAmountForPayload(draft.method, draft.amount);
  const currentAmount = feedingAmountForPayload(entry.method, entry.amount);
  if (nextAmount !== currentAmount) patch.amount = nextAmount;

  const nextNotes = String(draft.notes || "").trim();
  const currentNotes = String(entry.notes || "").trim();
  if (nextNotes !== currentNotes) patch.notes = nextNotes;

  return patch;
}
