import { useEffect, useId, useState } from "react";
import { api } from "../../api";
import Modal, { DeleteIconButton, FormButton, FormError, FormField, FormInput, FormSelect } from "../Modal";
import FormDiagnostics from "../FormDiagnostics";
import { dataScope, readAllPages } from "../../utils/babyDataRefresh";
import { colors } from "../../utils/colors";
import { localDateFromKey, localDateKey } from "../../utils/formatters";
import { useLanguage } from "../../utils/i18n";
import { apiErrorTranslationKey } from "../../utils/formValidation";
import { resolveActivityDatetime } from "../../utils/activityEditing";
import { milkWastePatchPayload, newMilkWasteRequestId } from "../../utils/milkWastePayload";
import { formatVolume } from "../../utils/units";

const LEGACY_LINK = "legacy";
const MINUTE_MS = 60 * 1000;
const BOTTLE_LOOKBACK_DAYS = 2;

function localDateTime(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function MilkWasteForm({ childId, entry, onDone, onClose }) {
  const { locale, t } = useLanguage();
  const bottleHelpId = useId();
  const errorId = useId();
  const selectedChild = entry?.child?.id ?? entry?.child ?? childId;
  // Keep the same key if the server saved the entry but the response was lost.
  const [requestId] = useState(() => entry?.id ? undefined : newMilkWasteRequestId());
  const [original] = useState(() => ({
    amount: entry?.amount != null ? String(entry.amount) : "",
    time: localDateTime(entry?.time ? new Date(entry.time) : new Date()),
    link: entry?.id && !Object.hasOwn(entry, "feeding_id") ? LEGACY_LINK : String(entry?.feeding_id ?? ""),
    note: entry?.note || "",
  }));
  const { time: originalTime, link: originalLink } = original;
  const [amount, setAmount] = useState(original.amount);
  const [time, setTime] = useState(originalTime);
  const [link, setLink] = useState(originalLink);
  const [bottles, setBottles] = useState(null);
  const [note, setNote] = useState(original.note);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState(null);
  const clearError = () => setFailure(null);

  // Keep the actual time on edits that only change the amount, note or link.
  const selectedTime = entry?.time && time === originalTime ? { value: entry.time } : resolveActivityDatetime(time, "time");
  const effectiveTime = selectedTime.value;
  const wasteTime = Date.parse(effectiveTime);
  const day = Number.isFinite(wasteTime) ? localDateKey(effectiveTime) : "";
  const bottleScope = selectedChild && day ? String(selectedChild) + ":" + day : null;
  useEffect(() => {
    if (!bottleScope) return;
    const controller = new AbortController();
    const cutoff = localDateFromKey(day);
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - BOTTLE_LOOKBACK_DAYS);
    const { max } = dataScope("day", "day", day);
    const params = {
      child: selectedChild,
      type: "breast milk",
      method: "bottle",
      start_min: cutoff.toISOString(),
      start_max: max,
      ordering: "-start",
    };
    readAllPages(api.getFeedings, params, controller.signal).then((entries) => {
      if (controller.signal.aborted) return;
      const candidates = entries.filter((item) => item.type === "breast milk" && item.method === "bottle" &&
        String(item.child?.id ?? item.child) === String(selectedChild) &&
        Number.isSafeInteger(item.id) && item.id > 0 &&
        Date.parse(item.start) >= Date.parse(params.start_min) && Date.parse(item.start) <= Date.parse(max));
      setBottles({ scope: bottleScope, candidates, failed: false });
    }).catch(() => {
      if (!controller.signal.aborted) setBottles({ scope: bottleScope, candidates: [], failed: true });
    });
    return () => controller.abort();
  }, [bottleScope, day, selectedChild]);

  const matchingBottles = bottles?.scope === bottleScope ? bottles : null;
  const candidates = (matchingBottles?.candidates || []).filter((item) =>
    Math.floor(Date.parse(item.start) / MINUTE_MS) <= Math.floor(wasteTime / MINUTE_MS));
  const dateFormatter = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const choices = [
    { value: "", label: t("form.milkWaste.noBottle") },
    ...candidates.map((item) => {
      const value = Number(item.amount);
      const date = dateFormatter.format(new Date(item.start));
      return { value: String(item.id), label: date + (value > 0 && Number.isFinite(value) ? " · " + formatVolume(value) : "") };
    }),
  ];
  if (originalLink === LEGACY_LINK) choices.unshift({ value: LEGACY_LINK, label: t("form.milkWaste.legacyBottle") });
  const linkedCandidate = candidates.some((candidate) => String(candidate.id) === link);
  if (link && link !== LEGACY_LINK && !linkedCandidate) {
    choices.push({
      value: link,
      label: t(link === originalLink ? "form.milkWaste.savedBottleUnavailable" : "form.milkWaste.selectedBottleUnavailable"),
    });
  }
  const bottleHelp = matchingBottles?.failed ? "form.milkWaste.bottleLoadFailed"
    : bottleScope && !matchingBottles ? "form.milkWaste.bottleLoading"
    : matchingBottles && candidates.length === 0 ? "form.milkWaste.noEligibleBottles"
    : "form.milkWaste.bottleHint";

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    clearError();
    const operation = entry?.id ? "edit" : "create";
    if (selectedTime.error) {
      setFailure({ error: selectedTime.error, fields: [selectedTime.field], operation });
      return;
    }
    const updateLink = !entry?.id || link !== originalLink;
    if (updateLink && link !== "" && !linkedCandidate) {
      setFailure({ error: "form.milkWaste.selectedBottleUnavailable", fields: ["feeding_id"], operation });
      return;
    }
    setSaving(true);
    try {
      if (entry?.id) {
        const patch = milkWastePatchPayload(original, { amount, time, effectiveTime, note, link });
        if (Object.keys(patch).length) await api.updateMilkWaste(entry.id, patch);
      } else {
        await api.createMilkWaste({
          request_id: requestId,
          child: selectedChild, amount: Number(amount), time: effectiveTime, note: note.trim(),
          feeding_id: link === "" ? null : Number(link),
        });
      }
      onDone();
    } catch (requestError) {
      const fields = requestError.code === "milk_waste_over_capacity" ? ["amount"]
        : requestError.code === "milk_waste_bottle_unavailable" ? ["feeding_id"] : [];
      setFailure({ error: requestError, operation, fields });
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!entry?.id || saving) return;
    clearError();
    setSaving(true);
    try {
      await api.deleteMilkWaste(entry.id);
      onDone();
    } catch (requestError) {
      setFailure({ error: requestError, operation: "delete" });
      setSaving(false);
    }
  };

  return (
    <Modal title={t(entry ? "form.milkWaste.edit" : "form.milkWaste.add")} onClose={onClose} busy={saving}>
      <form onSubmit={submit}>
        <FormField label={t("form.milkWaste.amount")}>
          <FormInput type="number" min="1" max="5000" step="1" value={amount}
            aria-invalid={failure?.fields?.includes("amount") || undefined}
            aria-describedby={failure?.fields?.includes("amount") ? errorId : undefined}
            onChange={(event) => { setAmount(event.target.value); clearError(); }} required autoFocus />
        </FormField>
        <FormField label={t("common.dateTime")}>
          <FormInput type="datetime-local" value={time} onChange={(event) => { setTime(event.target.value); clearError(); }} required />
        </FormField>
        <FormField label={t("form.milkWaste.bottle")}>
          <FormSelect options={choices} value={link}
            aria-label={t("form.milkWaste.bottle")} aria-invalid={failure?.fields?.includes("feeding_id") || undefined}
            aria-describedby={failure?.fields?.includes("feeding_id") ? errorId : bottleHelpId}
            onChange={(event) => { setLink(event.target.value); clearError(); }} />
          <div id={bottleHelpId} role="status" style={{ marginTop: 6, color: "var(--text-muted)", fontSize: 12, lineHeight: 1.4 }}>
            {t(bottleHelp)}
          </div>
        </FormField>
        <FormField label={t("common.note")}>
          <FormInput value={note} onChange={(event) => { setNote(event.target.value); clearError(); }} placeholder={t("form.milkWaste.placeholder")} maxLength={500} />
        </FormField>
        {failure && <div id={errorId}><FormError>{t(typeof failure.error === "string" ? failure.error : apiErrorTranslationKey(failure.error))}</FormError></div>}
        <FormDiagnostics error={failure?.error} fields={failure?.fields} operation={failure?.operation} activity="milkWaste" />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{ flex: 1 }}>
            <FormButton color={colors.milkWaste} disabled={saving}>
              {saving ? t("common.saving") : t(entry ? "form.saveChanges" : "form.milkWaste.save")}
            </FormButton>
          </div>
          {entry?.id && <DeleteIconButton color={colors.milkWaste} disabled={saving} onConfirm={remove} />}
        </div>
      </form>
    </Modal>
  );
}
