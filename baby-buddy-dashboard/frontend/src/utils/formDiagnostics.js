import { apiErrorTranslationKey } from "./formValidation.js";

const FIELD_LABELS = {
  start: "common.start", end: "common.end", date: "common.date", time: "common.time",
  amount: "common.quantity", note: "common.note", type: "form.feeding.type", method: "form.feeding.method",
  child: "form.feeding.diagnostics.child", timer: "form.feeding.diagnostics.timer",
  feeding_id: "form.milkWaste.bottle",
};
const ACTIVITIES = new Set(["feeding", "sleep", "pumping", "tummy", "diaper", "note", "timer", "milkWaste", "temperature", "weight", "height"]);
const OPERATIONS = new Set(["create", "edit", "timer", "delete"]);
const LOCAL_REASONS = new Set([
  "endBeforeStart", "invalidDateTime", "nonexistentLocalTime", "ambiguousLocalTime",
  "duplicate", "invalid", "save", "timerChanged", "feedingFuture", "feedingOverlap", "feedingDuration",
  "feedingAmount", "feedingTimer", "feedingChild", "feedingInvalid", "timerStopped", "timerStartChanged",
  "feedingBelowWaste", "milkWasteOverCapacity",
  "unconfirmed", "timeout", "connection", "server", "authorization",
  "ingressSession", "ingressForbidden", "dashboardAccess", "babyBuddyForbidden",
]);
const releasePattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

const safeReason = key => {
  if (key === "form.milkWaste.selectedBottleUnavailable") return "bottleUnavailable";
  const suffix = typeof key === "string" && key.startsWith("form.error.") ? key.slice(11) : null;
  return LOCAL_REASONS.has(suffix) ? suffix : "invalid";
};

// Only allowlisted labels, numeric HTTP status, release and UTC offsets may be shared.
// In particular, never serialize a request, upstream response, record or timestamp.
export function formDiagnosticText({ error, details, activity, operation, fields, version }, t) {
  if (!error && !details) return "";
  const local = typeof error === "string";
  const reason = safeReason(details?.key ?? (local ? error : apiErrorTranslationKey(error)));
  const rawStatus = details?.status ?? error?.status;
  const status = Number(rawStatus);
  const listed = fields ?? details?.fields;
  const names = (Array.isArray(listed) ? listed : []).filter(field => typeof field === "string" && Object.hasOwn(FIELD_LABELS, field));
  const action = details?.diagnostic?.operation ?? operation;
  const stage = details?.diagnostic?.stage ?? (local ? "form" : "request");
  const offsets = details?.diagnostic?.offsets;
  const prefix = "form.feeding.diagnostics.";
  const lines = [
    ...(typeof version === "string" && releasePattern.test(version) ? [`${t("form.diagnostics.version")}: ${version}`] : []),
    ...(ACTIVITIES.has(activity) ? [`${t("form.diagnostics.activity")}: ${t("activity." + activity)}`] : []),
    `${t(prefix + "reason")}: ${reason}`,
    ...(Number.isInteger(status) && status >= 100 && status <= 599 ? [`${t(prefix + "status")}: ${status}`] : []),
    ...(names.length ? [`${t(prefix + "fields")}: ${[...new Set(names)].map(field => t(FIELD_LABELS[field])).join(", ")}`] : []),
    ...(OPERATIONS.has(action) ? [`${t(prefix + "operation")}: ${t((activity === "feeding" ? prefix : "form.diagnostics.") + "operation." + action)}`] : []),
    `${t(prefix + "stage")}: ${t(prefix + "stage." + (stage === "form" ? "form" : "request"))}`,
  ];
  for (const entry of Array.isArray(offsets) ? offsets : []) {
    const { field, offset, source } = entry || {};
    if (!["start", "end"].includes(field) || !["submitted", "stored"].includes(source) || typeof offset !== "string" || !/^UTC[+-]\d{2}:\d{2}$/.test(offset)) continue;
    lines.push(`${t(prefix + "offset")} (${t(FIELD_LABELS[field])}, ${t(prefix + source)}): ${offset}`);
  }
  return lines.join("\n");
}
