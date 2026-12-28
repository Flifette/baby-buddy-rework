export function activityAvailability(hasValue, failed, finished = false) {
  if (hasValue) return failed ? "stale" : "ready";
  return failed || finished ? "unavailable" : "loading";
}

export function canShowActivityValue(state) {
  return state !== "loading" && state !== "unavailable";
}

export function activityMessageKey(state, emptyKey) {
  if (state === "loading") return "common.loading";
  if (state === "unavailable") return "common.dataUnavailable";
  return emptyKey;
}
