import { formatLocalDatetimeInput, INVALID_DATETIME, selectedDatetimeInstant, storedDatetimeInstant } from "./datetime.js";

export function resolveActivityDatetime(input, field = "time") {
  const { date, error } = selectedDatetimeInstant(input);
  return error ? { error, field } : { value: date.toISOString() };
}

export function activityDatePatch(entry, field, input, originalInput) {
  if (entry && input === originalInput) return { dates: {} };
  const resolved = resolveActivityDatetime(input, field);
  return resolved.error ? resolved : { dates: { [field]: resolved.value } };
}

// Baby Buddy serializes up to six fractional digits; Date preserves only three.
// Keep the additional precision for duration/range math, even at minute boundaries.
function exactMicroseconds(value) {
  const date = storedDatetimeInstant(value);
  if (!date) return null;
  const fraction = /\.(\d+)(?:Z|[+-]\d{2}:?\d{2})$/i.exec(value)?.[1] ?? "";
  const remainder = fraction.padEnd(6, "0").slice(3, 6);
  return BigInt(date.getTime()) * 1000n + BigInt(remainder);
}

export function shiftActivityEndExactly(entry, input, { allowEqual = false } = {}) {
  const start = exactMicroseconds(entry?.start);
  const end = exactMicroseconds(entry?.end);
  const { value } = resolveActivityDatetime(input, "start");
  if (!value || start === null || end === null || end < start || (!allowEqual && end === start)) return null;
  const shifted = exactMicroseconds(value) + end - start;
  const subMilliseconds = (shifted % 1000n + 1000n) % 1000n;
  const date = new Date(Number((shifted - subMilliseconds) / 1000n));
  if (!Number.isFinite(date.getTime())) return null;
  const iso = date.toISOString();
  const instant = subMilliseconds ? iso.slice(0, -1) + String(subMilliseconds).padStart(3, "0") + "Z" : iso;
  return { forStart: input, local: formatLocalDatetimeInput(date), instant };
}

export function activityRangePatch(entry, { start, end, originalStart, originalEnd, shiftedEnd }, { allowEqual = false } = {}) {
  const startResult = activityDatePatch(entry, "start", start, originalStart);
  if (startResult.error) return startResult;
  const automaticEnd = entry && Object.hasOwn(startResult.dates, "start") &&
    shiftedEnd?.forStart === start && shiftedEnd.local === end ? shiftedEnd.instant : null;
  const endResult = automaticEnd ? { dates: { end: automaticEnd } } : activityDatePatch(entry, "end", end, originalEnd);
  if (endResult.error) return endResult;

  const dates = { ...startResult.dates, ...endResult.dates };
  const effective = { start: dates.start ?? entry?.start, end: dates.end ?? entry?.end };
  // Editing only a note isn't permission to rewrite or revalidate old times.
  if (!Object.keys(dates).length) return { dates, effective };

  const exactStart = exactMicroseconds(effective.start);
  const exactEnd = exactMicroseconds(effective.end);
  if (exactStart === null) return { error: INVALID_DATETIME, field: "start" };
  if (exactEnd === null) return { error: INVALID_DATETIME, field: "end" };
  if (exactEnd < exactStart || (!allowEqual && exactEnd === exactStart)) {
    return { error: "form.error.endBeforeStart", field: dates.end ? "end" : "start" };
  }
  return { dates, effective };
}

export function activityTextPatch(entry, field, input) {
  const value = input.trim();
  return value === String(entry?.[field] ?? "").trim() ? {} : { [field]: value };
}

export function measurementDateInput(storedDate, now = new Date()) {
  // Calendar dates are not UTC instants: do not convert an API date to a Date.
  return storedDate ?? formatLocalDatetimeInput(now).slice(0, 10);
}

export function measurementPatch(entry, field, input, date) {
  const value = Number(input);
  if (!input.trim() || !Number.isFinite(value)) return { error: "form.validation.invalid", field };
  const data = {};
  if (entry?.[field] == null || value !== Number(entry[field])) data[field] = value;
  if (date !== undefined && date !== entry?.date) {
    const calendar = /^\d{4}-\d{2}-\d{2}$/.test(date) && !date.startsWith("0000") ? new Date(`${date}T00:00:00Z`) : null;
    if (!calendar || !Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 10) !== date) {
      return { error: "form.validation.invalid", field: "date" };
    }
    data.date = date;
  }
  return { data };
}

export function measurementInputLimits(entry, field, input, limits) {
  const value = Number(input);
  if (entry?.[field] == null || !input.trim() || !Number.isFinite(value) || value !== Number(entry[field])) {
    return limits;
  }
  // Imported readings can have more precision than the input step. Allow the
  // stored number to remain untouched while another field changes.
  const below = limits.min != null && value < Number(limits.min);
  const above = limits.max != null && value > Number(limits.max);
  const steps = (value - Number(limits.min ?? 0)) / Number(limits.step);
  if (!below && !above && Math.abs(steps - Math.round(steps)) < 1e-9) return limits;
  return { min: below ? undefined : limits.min, max: above ? undefined : limits.max, step: "any" };
}
