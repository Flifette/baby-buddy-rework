import { useState } from "react";
import { api } from "../../api";
import Modal, { FormField, FormInput, FormButton, FormError, DeleteIconButton } from "../Modal";
import FormDiagnostics from "../FormDiagnostics";

import { colors } from "../../utils/colors";
import { useLanguage } from "../../utils/i18n";
import { formatTime } from "../../utils/formatters";
import { apiErrorTranslationKey, findSleepOverlap } from "../../utils/formValidation";
import { formatLocalDatetimeInput } from "../../utils/datetime";
import { activityRangePatch, activityTextPatch } from "../../utils/activityEditing";

export default function SleepForm({ childId, timerId, timerError, onTimerStopped, timerStart, entry, sleepEntries = [], onDone, onClose }) {
  const { language, t } = useLanguage();
  const isEdit = !!entry;
  const operation = isEdit ? "edit" : timerId ? "timer" : "create";
  const [{ originalStart, originalEnd }] = useState(() => {
    const now = Date.now();
    return {
      originalStart: formatLocalDatetimeInput(new Date(entry?.start ?? now - 60 * 60 * 1000)),
      originalEnd: formatLocalDatetimeInput(new Date(entry?.end ?? now)),
    };
  });
  const [start, setStart] = useState(originalStart);
  const [end, setEnd] = useState(originalEnd);
  const [notes, setNotes] = useState(entry?.notes || "");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState(null);
  const clearError = () => setFailure(null);
  const error = failure && t(failure.key ?? apiErrorTranslationKey(failure.error), failure.params);
  const remove = async () => {
    if (!entry?.id || saving) return;
    clearError();
    setSaving(true);
    try {
      await api.deleteSleep(entry.id);
      onDone();
    } catch (requestError) {
      setFailure({ error: requestError, operation: "delete" });
      setSaving(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || timerError) return;
    clearError();
    const timing = operation === "timer" ? { dates: {}, effective: {} }
      : activityRangePatch(entry, { start, end, originalStart, originalEnd });
    if (timing.error) {
      setFailure({ error: timing.error, key: timing.error, fields: [timing.field] });
      return;
    }
    const overlap = (!isEdit || Object.keys(timing.dates).length > 0) && findSleepOverlap(sleepEntries, {
      timerId,
      timerStart,
      ...timing.effective,
      excludedId: entry?.id,
    });
    if (overlap) {
      const key = overlap.nap ? "form.error.napOverlap" : "form.error.sleepOverlap";
      setFailure({ error: key, key, params: { start: formatTime(overlap.start, language), end: formatTime(overlap.end, language) } });
      return;
    }
    setSaving(true);
    try {
      const data = { ...timing.dates, ...activityTextPatch(entry, "notes", notes) };
      if (isEdit) {
        if (Object.keys(data).length) await api.updateSleep(entry.id, data);
      } else {
        data.child = childId;
        if (timerId) data.timer = timerId;
        await api.createSleep(data);
      }
      onDone();
    } catch (requestError) {
      if (timerId && apiErrorTranslationKey(requestError) === "form.error.timerStopped") onTimerStopped();
      setFailure({ error: requestError });
      setSaving(false);
    }
  };

  return (
    <Modal title={t(isEdit ? "form.sleep.edit" : "form.sleep.add")} onClose={onClose} busy={saving}>
      <form onSubmit={handleSubmit}>
        {!isEdit && timerId ? (
          <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 16 }}>
            {t("form.sleep.timerHint")}
          </p>
        ) : (
          <>
            <FormField label={t("common.start")}>
              <FormInput
                type="datetime-local"
                value={start}
                onChange={(e) => { setStart(e.target.value); clearError(); }}
                required
              />
            </FormField>
            <FormField label={t("common.end")}>
              <FormInput
                type="datetime-local"
                value={end}
                onChange={(e) => { setEnd(e.target.value); clearError(); }}
                required
              />
            </FormField>
          </>
        )}
        <FormField label={t("common.note")}>
          <FormInput
            type="text"
            value={notes}
            onChange={(e) => { setNotes(e.target.value); clearError(); }}
          placeholder={t("common.optional")}
          />
        </FormField>
        <FormError>{timerError ? t(timerError) : error}</FormError>
        <FormDiagnostics error={failure?.error} fields={failure?.fields} activity="sleep" operation={failure?.operation ?? operation} />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}><div style={{ flex: 1 }}><FormButton color={colors.sleep} disabled={saving || !!timerError}>
          {saving ? t("common.saving") : t(isEdit ? "form.sleep.editAction" : "form.sleep.save")}
        </FormButton></div>{isEdit && <DeleteIconButton color={colors.sleep} disabled={saving} onConfirm={remove} />}</div>
      </form>
    </Modal>
  );
}
