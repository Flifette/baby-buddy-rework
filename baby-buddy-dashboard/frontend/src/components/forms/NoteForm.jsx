import { useState } from "react";
import { api } from "../../api";
import Modal, { FormField, FormInput, FormButton, FormError, DeleteIconButton } from "../Modal";
import FormDiagnostics from "../FormDiagnostics";
import { colors } from "../../utils/colors";
import { useLanguage } from "../../utils/i18n";
import { apiErrorTranslationKey } from "../../utils/formValidation";
import { formatLocalDatetimeInput } from "../../utils/datetime";
import { activityDatePatch, activityTextPatch } from "../../utils/activityEditing";

export default function NoteForm({ childId, entry, onDone, onClose }) {
  const { language, t } = useLanguage();
  const isEdit = !!entry;
  const [originalTime] = useState(() => formatLocalDatetimeInput(new Date(entry?.time ?? Date.now())));
  const [time, setTime] = useState(originalTime);
  const [note, setNote] = useState(entry?.note || "");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState(null);
  const clearError = () => setFailure(null);
  const error = failure && t(failure.key ?? apiErrorTranslationKey(failure.error));
  const remove = async () => {
    if (!entry?.id || saving) return;
    clearError();
    setSaving(true);
    try {
      await api.deleteNote(entry.id);
      onDone();
    } catch (requestError) {
      setFailure({ error: requestError, operation: "delete" });
      setSaving(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    clearError();
    if (!note.trim()) {
      setFailure({ key: "form.validation.required", error: "form.validation.required", fields: ["note"] });
      return;
    }
    const timing = activityDatePatch(entry, "time", time, originalTime);
    if (timing.error) {
      setFailure({ key: timing.error, error: timing.error, fields: [timing.field] });
      return;
    }
    setSaving(true);
    try {
      const data = { ...timing.dates, ...activityTextPatch(entry, "note", note) };
      if (isEdit) {
        if (Object.keys(data).length) await api.updateNote(entry.id, data);
      } else {
        data.child = childId;
        await api.createNote(data);
      }
      onDone();
    } catch (requestError) {
      setFailure({ error: requestError });
      setSaving(false);
    }
  };

  return (
    <Modal title={t(isEdit ? "form.note.edit" : "form.note.add")} onClose={onClose} busy={saving}>
      <form onSubmit={handleSubmit}>
        <FormField label={t("common.time")}>
          <FormInput
            type="datetime-local"
            value={time}
            onChange={(e) => { setTime(e.target.value); clearError(); }}
            required
          />
        </FormField>
        <FormField label={t("common.note")}>
          <textarea
            value={note}
            onChange={(e) => { setNote(e.target.value); clearError(); }}
            rows={3}
            autoFocus
            required
            lang={language}
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid var(--border)",
              background: "var(--bg)",
              color: "var(--text)",
              fontSize: 14,
              fontFamily: "inherit",
              outline: "none",
              resize: "vertical",
            }}
          />
        </FormField>
        <FormError>{error}</FormError>
        <FormDiagnostics error={failure?.error} fields={failure?.fields} activity="note" operation={failure?.operation ?? (isEdit ? "edit" : "create")} />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}><div style={{ flex: 1 }}><FormButton color={colors.note} disabled={saving}>
          {saving ? t("common.saving") : t(isEdit ? "form.note.edit" : "form.note.save")}
        </FormButton></div>{isEdit && <DeleteIconButton color={colors.note} disabled={saving} onConfirm={remove} />}</div>
      </form>
    </Modal>
  );
}
