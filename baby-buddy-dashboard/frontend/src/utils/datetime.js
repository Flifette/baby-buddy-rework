export function localDatetimeToApi(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toISOString();
}

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
export const INVALID_DATETIME = "form.error.invalidDateTime";

export function formatLocalDatetimeInput(date) {
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (part) => String(part).padStart(2, "0");
  const year = String(date.getFullYear()).padStart(4, "0");
  return `${year}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function storedDatetimeInstant(value) {
  // An unchanged field represents the API's absolute instant, not the minute
  // displayed by the input. Don't reinterpret an offset-less stored date.
  if (typeof value !== "string" || !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function selectedDatetimeInstant(value) {
  const parts = typeof value === "string" && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!parts) return { error: INVALID_DATETIME };
  const [year, month, day, hour, minute] = parts.slice(1).map(Number);
  const calendar = new Date(0);
  calendar.setUTCFullYear(year, month - 1, day);
  if (year < 1 || hour > 23 || minute > 59 ||
      calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) {
    return { error: INVALID_DATETIME };
  }

  const date = new Date(value);
  const instant = date.getTime();
  if (!Number.isFinite(instant)) return { error: INVALID_DATETIME };
  if (formatLocalDatetimeInput(date) !== value) return { error: "form.error.nonexistentLocalTime" };

  // Date chooses one occurrence for a repeated local time. If either offset
  // around a transition produces the same minute, require an unambiguous edit.
  const offset = date.getTimezoneOffset();
  for (const neighbor of [instant - DAY_MS, instant + DAY_MS]) {
    const difference = new Date(neighbor).getTimezoneOffset() - offset;
    if (difference && formatLocalDatetimeInput(new Date(instant + difference * MINUTE_MS)) === value) {
      return { error: "form.error.ambiguousLocalTime" };
    }
  }
  return { date };
}
