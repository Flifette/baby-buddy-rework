export function milkWastePatchPayload(original, draft) {
  const patch = {};
  const amount = Number(draft.amount);
  if (amount !== Number(original.amount)) patch.amount = amount;

  // Compare the visible input, not a reconstruction of the stored instant.
  // The form shows only minutes, so sending it unchanged would lose precision.
  if (draft.time !== original.time) patch.time = draft.effectiveTime;

  const note = String(draft.note ?? "").trim();
  if (note !== String(original.note ?? "").trim()) patch.note = note;

  // An empty selection explicitly unlinks. The legacy state (missing link)
  // remains untouched when its selection has not changed.
  if (draft.link !== original.link) patch.feeding_id = draft.link === "" ? null : Number(draft.link);

  return patch;
}
