export function findTimeOverlap(entries, startValue, endValue, excludedId) {
  const start = new Date(startValue);
  const end = new Date(endValue);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;

  return entries.find((entry) => {
    if (excludedId != null && String(entry.id) === String(excludedId)) return false;
    const entryStart = new Date(entry.start);
    const entryEnd = new Date(entry.end);
    if (Number.isNaN(entryStart.getTime()) || Number.isNaN(entryEnd.getTime())) return false;
    return start < entryEnd && end > entryStart;
  }) || null;
}

export function findSleepOverlap(entries, { timerId, timerStart, start, end, excludedId }, now = new Date()) {
  const rangeStart = timerId ? timerStart : start;
  const rangeEnd = timerId ? now : end;
  return findTimeOverlap(entries, rangeStart, rangeEnd, excludedId);
}

export function apiErrorTranslationKey(error) {
  if (error?.uncertain || ["baby_buddy_unconfirmed_write", "request_unconfirmed_write"].includes(error?.code)) {
    return "form.error.unconfirmed";
  }
  if (["baby_buddy_timeout", "request_timeout"].includes(error?.code)) return "form.error.timeout";
  if (["baby_buddy_unavailable", "request_network"].includes(error?.code)) return "form.error.connection";
  if (["baby_buddy_invalid_response", "request_invalid_response"].includes(error?.code)) return "form.error.server";
  if (error?.code === "milk_waste_over_capacity") return "form.error.milkWasteOverCapacity";
  if (error?.code === "milk_waste_bottle_unavailable") return "form.milkWaste.selectedBottleUnavailable";

  const status = Number(error?.status || /API error (\d+)/i.exec(error?.message || "")?.[1] || 0);
  const detail = `${error?.detail || ""} ${error?.message || ""}`.toLowerCase();
  if (!status && /failed to fetch|network|connexion|connection/.test(detail)) return "form.error.connection";
  if (status === 401 || status === 403) {
    if (error?.code === "ingress_session") return "form.error.ingressSession";
    if (error?.code === "ingress_forbidden") return "form.error.ingressForbidden";
    if (error?.code === "dashboard_access") return "form.error.dashboardAccess";
    if (error?.code === "baby_buddy_authorization" && status === 403) return "form.error.babyBuddyForbidden";
    return "form.error.authorization";
  }
  if (status === 400 && timerNoLongerExists(error)) return "form.error.timerStopped";
  if (status === 409 || /already exists|déjà|duplicate|unique|overlap|chevauch|intersects the specified time period/.test(detail)) return "form.error.duplicate";
  if (status === 400 || /required|invalid|not a valid|incorrect|must be|ensure this/.test(detail)) return "form.error.invalid";
  if (status >= 500) return "form.error.server";
  return "form.error.save";
}

const FEEDING_FIELDS = ["start", "end", "amount", "type", "method", "timer", "child"];
const VALIDATION_STATUSES = new Set([400, 409, 422]);
const NON_VALIDATION_ERROR_KEYS = new Set([
  "form.error.unconfirmed", "form.error.timeout", "form.error.connection",
  "form.error.server", "form.error.authorization",
]);

const FEEDING_ERROR_RULES = [
  {
    key: "form.error.feedingFuture",
    codes: ["time_invalid", "date_invalid"],
    message: /^(?:(?:date(?:\/time)?|(?:start |end )?time) can ?not be in the future|la date\s*\/\s*heure ne peut pas etre dans le futur|data\s*\/\s*hora nao podem ser no futuro)\b/,
  },
  {
    key: "form.error.endBeforeStart",
    codes: ["end_before_start"],
    message: /^(?:start time must come before end time|(?:the )?end time must be (?:later than|after) the start time|l'heure de debut doit arriver avant l'heure de fin|l'heure de fin doit etre posterieure a l'heure de debut|hora de inicio deve ser antes da hora do final)\b/,
    fields: ["start", "end"],
  },
  {
    key: "form.error.feedingOverlap",
    codes: ["period_intersection"],
    message: /^(?:another entry intersects the specified time period|une autre entree coupe la periode specifiee|outra entrada cruza o periodo de tempo especificado)\b/,
    fields: ["start", "end"],
  },
  {
    key: "form.error.feedingDuration",
    codes: ["max_duration"],
    message: /^(?:duration too long|duree trop longue|duracao muito longa)\b/,
    fields: ["start", "end"],
  },
];

function validationMessages(value, field = null) {
  const entries = Array.isArray(value) ? value.slice(0, 8) : [value];
  return entries.flatMap((entry) => {
    if (typeof entry === "string" && entry.trim()) return [{ field, message: entry }];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const code = Object.hasOwn(entry, "code") && typeof entry.code === "string" ? entry.code : "";
    const message = ["message", "detail"].find((key) => Object.hasOwn(entry, key) && typeof entry[key] === "string");
    return code || message ? [{ field, code, message: message ? entry[message] : "" }] : [];
  });
}

function feedingValidationMessages(error, message) {
  let detail = error?.detail;
  if (typeof detail === "string") {
    // The proxy can return large responses. Inspect only bounded, recognized validation shapes.
    if (detail.length > 64 * 1024) detail = null;
    else {
      try { detail = JSON.parse(detail); } catch { /* Older APIs may give plain text. */ }
    }
  }
  const messages = validationMessages(message.match(/^API error \d{3}:\s*(.+)$/i)?.[1]);
  if (typeof error?.code === "string") messages.push({ field: null, code: error.code });
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) {
    return [...messages, ...validationMessages(detail)];
  }
  for (const body of [detail, detail.detail]) {
    if (!body || typeof body !== "object" || Array.isArray(body)) continue;
    messages.push(...validationMessages(body));
    for (const field of [...FEEDING_FIELDS, "non_field_errors", "__all__"]) {
      if (Object.hasOwn(body, field)) {
        messages.push(...validationMessages(body[field], FEEDING_FIELDS.includes(field) ? field : null));
      }
    }
  }
  return messages;
}

function normalizeValidationMessage(value) {
  return (value || "").slice(0, 512).normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/’/g, "'").trim().toLowerCase();
}

// A timer can disappear after the last refresh but before the activity POST.
// Only treat a missing timer as final, not a permission or transport failure.
function timerNoLongerExists(error) {
  return feedingValidationMessages(error, "").some(({ field, code, message }) =>
    field === "timer" && (code === "does_not_exist" ||
      /\b(no longer exists|does not exist|n'existe (pas|plus)|nao existe)\b/.test(normalizeValidationMessage(message))));
}

// Only known translation keys, field names and an HTTP status leave this function.
// In particular, upstream overlap messages can contain an HTML link and exact times.
export function feedingApiErrorInfo(error) {
  const message = typeof error?.message === "string" ? error.message.slice(0, 512) : "";
  const statusValue = Number(error?.status || /^API error (\d{3})\b/i.exec(message)?.[1] || 0);
  const status = Number.isInteger(statusValue) && statusValue >= 100 && statusValue <= 599 ? statusValue : null;
  const fallback = apiErrorTranslationKey({
    status, message, uncertain: error?.uncertain, code: error?.code,
    detail: typeof error?.detail === "string" ? error.detail.slice(0, 512) : "",
  });
  if (!VALIDATION_STATUSES.has(status) || NON_VALIDATION_ERROR_KEYS.has(fallback)) {
    return { key: fallback, fields: [], status };
  }
  if (error?.code === "feeding_below_waste") {
    return { key: "form.error.feedingBelowWaste", fields: ["amount"], status };
  }

  const messages = feedingValidationMessages(error, message);
  const knownFields = new Set(messages.flatMap(({ field }) => field ? [field] : []));
  const fields = () => FEEDING_FIELDS.filter((field) => knownFields.has(field));
  for (const rule of FEEDING_ERROR_RULES) {
    const matches = messages.filter((entry) => rule.codes.includes(entry.code)
      || rule.message.test(normalizeValidationMessage(entry.message)));
    if (!matches.length) continue;
    if (rule.fields) rule.fields.forEach((field) => knownFields.add(field));
    else for (const entry of matches) {
      if (entry.field) continue;
      const namedTimeField = /^(start|end) time\b/.exec(normalizeValidationMessage(entry.message))?.[1];
      // A non-field future rejection doesn't tell us which instant is wrong.
      if (namedTimeField) knownFields.add(namedTimeField);
    }
    return { key: rule.key, fields: fields(), status };
  }

  if (knownFields.size === 1 && knownFields.has("amount")) {
    return { key: "form.error.feedingAmount", fields: fields(), status };
  }
  if (knownFields.size === 1 && knownFields.has("timer")) {
    const key = status === 400 && timerNoLongerExists(error) ? "form.error.timerStopped" : "form.error.feedingTimer";
    return { key, fields: fields(), status };
  }
  if (knownFields.size === 1 && knownFields.has("child")) {
    return { key: "form.error.feedingChild", fields: fields(), status };
  }
  if (knownFields.size && fields().every((field) => field === "start" || field === "end")) {
    return { key: "form.error.invalidDateTime", fields: fields(), status };
  }
  const key = knownFields.size ? "form.error.invalid"
    : status === 409 ? "form.error.duplicate" : "form.error.feedingInvalid";
  return { key, fields: fields(), status };
}
