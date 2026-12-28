import { useState } from "react";
import { api } from "../../api";
import Modal, { FormField, FormInput, FormButton, FormError, DeleteIconButton } from "../Modal";
import FormDiagnostics from "../FormDiagnostics";
import { colors } from "../../utils/colors";
import { useLanguage } from "../../utils/i18n";
import { apiErrorTranslationKey } from "../../utils/formValidation";
import { formatLocalDatetimeInput } from "../../utils/datetime";
import { activityRangePatch, activityTextPatch } from "../../utils/activityEditing";

export default function TummyTimeForm({ childId, timerId, timerError, onTimerStopped, entry, onDone, onClose }) {
  const { t } = useLanguage();
  const isEdit = !!entry;
  const operation = isEdit ? "edit" : timerId ? "timer" : "create";
  const [{ originalStart, originalEnd }] = useState(() => {
    const now = Date.now();
    return {
      originalStart: formatLocalDatetimeInput(new Date(entry?.start ?? now - 10 * 60 * 1000)),
      originalEnd: formatLocalDatetimeInput(new Date(entry?.end ?? now)),
    };
  });
  const [milestone, setMilestone] = useState(entry?.milestone || "");
  const [start, setStart] = useState(originalStart);
  const [end, setEnd] = useState(originalEnd);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState(null);
  const clearError = () => setFailure(null);
  const error = failure && t(failure.key ?? apiErrorTranslationKey(failure.error));
  const remove = async () => {
    if (!entry?.id || saving) return;
    clearError();
    setSaving(true);
    try {
      await api.deleteTummyTime(entry.id);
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
    const timing = operation === "timer" ? { dates: {} }
      : activityRangePatch(entry, { start, end, originalStart, originalEnd });
    if (timing.error) {
      setFailure({ key: timing.error, error: timing.error, fields: [timing.field] });
      return;
    }
    setSaving(true);
    try {
      const data = { ...timing.dates, ...activityTextPatch(entry, "milestone", milestone) };
      if (isEdit) {
        if (Object.keys(data).length) await api.updateTummyTime(entry.id, data);
      } else {
        data.child = childId;
        if (timerId) data.timer = timerId;
        await api.createTummyTime(data);
      }
      onDone();
    } catch (requestError) {
      if (timerId && apiErrorTranslationKey(requestError) === "form.error.timerStopped") onTimerStopped();
      setFailure({ error: requestError });
      setSaving(false);
    }
  };

  return (
    <Modal title={t(isEdit ? "form.tummy.edit" : "form.tummy.add")} onClose={onClose} busy={saving}>
      <form onSubmit={handleSubmit}>
        {!isEdit && timerId ? (
          <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 16 }}>
            {t("form.tummy.timerHint")}
          </p>
        ) : null}
        {(isEdit || !timerId) && (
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
            <FormField label={t("form.tummy.milestone")}>
          <FormInput
            value={milestone}
            onChange={(e) => { setMilestone(e.target.value); clearError(); }}
            placeholder={t("form.tummy.placeholder")}
          />
        </FormField>
        <FormError>{timerError ? t(timerError) : error}</FormError>
        <FormDiagnostics error={failure?.error} fields={failure?.fields} activity="tummy" operation={failure?.operation ?? operation} />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}><div style={{ flex: 1 }}><FormButton color={colors.tummy} disabled={saving || !!timerError}>
          {saving ? t("common.saving") : t(isEdit ? "form.tummy.editAction" : "form.tummy.save")}
        </FormButton></div>{isEdit && <DeleteIconButton color={colors.tummy} disabled={saving} onConfirm={remove} />}</div>
      </form>
    </Modal>
  );
}
