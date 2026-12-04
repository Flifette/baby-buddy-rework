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

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const INVALID_DATE = "form.error.invalidDateTime";

export function toFeedingLocalDatetime(date) {
  if (!Number.isFinite(date.getTime())) return "";
  return toLocalDatetime(date).padStart(16, "0");
}

function storedFeedingInstant(value) {
  // An unchanged field represents the API's absolute instant, not the minute
  // shown by the input. Do not interpret an offset-less value as a local time.
  if (typeof value !== "string" || !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function selectedFeedingInstant(value) {
  const parts = typeof value === "string" && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!parts) return { error: INVALID_DATE };
  const [year, month, day, hour, minute] = parts.slice(1).map(Number);
  const calendar = new Date(0);
  calendar.setUTCFullYear(year, month - 1, day);
  if (year < 1 || hour > 23 || minute > 59 ||
      calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) {
    return { error: INVALID_DATE };
  }

  const date = new Date(value);
  const instant = date.getTime();
  if (!Number.isFinite(instant)) return { error: INVALID_DATE };
  if (toFeedingLocalDatetime(date) !== value) return { error: "form.error.nonexistentLocalTime" };

  // Date chooses one occurrence for a repeated local time. If either offset
  // around a transition produces the same minute, require an unambiguous edit.
  const offset = date.getTimezoneOffset();
  for (const neighbor of [instant - DAY_MS, instant + DAY_MS]) {
    const difference = new Date(neighbor).getTimezoneOffset() - offset;
    if (difference && toFeedingLocalDatetime(new Date(instant + difference * MINUTE_MS)) === value) {
      return { error: "form.error.ambiguousLocalTime" };
    }
  }
  return { date };
}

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
