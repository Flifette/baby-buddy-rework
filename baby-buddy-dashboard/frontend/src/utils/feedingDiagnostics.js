function browserOffsetAt(value) {
  if (typeof value !== "string" || !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null;
  const minutes = -new Date(value).getTimezoneOffset();
  if (!Number.isInteger(minutes)) return null;
  const hours = String(Math.floor(Math.abs(minutes) / 60)).padStart(2, "0");
  const remainder = String(Math.abs(minutes) % 60).padStart(2, "0");
  return `UTC${minutes < 0 ? "-" : "+"}${hours}:${remainder}`;
}

// Capture the browser offsets used for this attempt, not the current offset.
// Never keep the actual dates, amounts, identifiers or notes in the diagnostic.
export function feedingDiagnosticContext(operation, stage, { payload = {}, entry } = {}) {
  const offsets = [];
  if (stage === "request" && (operation === "create" || operation === "edit")) {
    for (const field of ["start", "end"]) {
      const submitted = Object.hasOwn(payload, field);
      const offset = browserOffsetAt(submitted ? payload[field] : entry?.[field]);
      if (offset) offsets.push({ field, offset, source: submitted ? "submitted" : "stored" });
    }
  }
  return { operation, stage, offsets };
}
