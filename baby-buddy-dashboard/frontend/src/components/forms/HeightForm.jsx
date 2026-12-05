import { useState } from "react";
import { api } from "../../api";
import Modal, { FormField, FormInput, FormButton, FormError, DeleteIconButton } from "../Modal";
import FormDiagnostics from "../FormDiagnostics";
import { colors } from "../../utils/colors";
import { useUnits } from "../../utils/units";
import { useLanguage } from "../../utils/i18n";
import { apiErrorTranslationKey } from "../../utils/formValidation";
import { measurementDateInput, measurementInputLimits, measurementPatch } from "../../utils/activityEditing";

const LIMITS = { min: "0.1", max: "200", step: "0.1" };

export default function HeightForm({ childId, entry, onDone, onClose }) {
  const units = useUnits();
  const { t } = useLanguage();
  const isEdit = !!entry;
  const [height, setHeight] = useState(entry?.height != null ? String(entry.height) : "");
  const [date, setDate] = useState(() => measurementDateInput(entry?.date));
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState(null);
  const clearError = () => setFailure(null);
  const error = failure && t(failure.key ?? apiErrorTranslationKey(failure.error));
  const remove = async () => {
    if (!entry?.id || saving) return;
    clearError();
    setSaving(true);
    try {
      await api.deleteHeight(entry.id);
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
    const prepared = measurementPatch(entry, "height", height, date);
    if (prepared.error) {
      setFailure({ key: prepared.error, error: prepared.error, fields: [prepared.field] });
      return;
    }
    setSaving(true);
    try {
      const { data } = prepared;
      if (isEdit) {
        if (Object.keys(data).length) await api.updateHeight(entry.id, data);
      } else {
        await api.createHeight({ child: childId, ...data });
      }
      onDone();
    } catch (requestError) {
      setFailure({ error: requestError });
      setSaving(false);
    }
  };

  return (
    <Modal title={t(isEdit ? "form.height.edit" : "form.height.add")} onClose={onClose} busy={saving}>
      <form onSubmit={handleSubmit}>
        <FormField label={`${t("activity.height")} (${units.length})`}>
          <FormInput
            type="number"
            value={height}
            onChange={(e) => { setHeight(e.target.value); clearError(); }}
            placeholder="50.0"
            {...measurementInputLimits(entry, "height", height, LIMITS)}
            autoFocus
            required
          />
        </FormField>
        <FormField label={t("common.date")}>
          <FormInput
            type="date"
            value={date}
            onChange={(e) => { setDate(e.target.value); clearError(); }}
            required
          />
        </FormField>
        <FormError>{error}</FormError>
        <FormDiagnostics error={failure?.error} fields={failure?.fields} activity="height" operation={failure?.operation ?? (isEdit ? "edit" : "create")} />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}><div style={{ flex: 1 }}><FormButton color={colors.height} disabled={saving}>
          {saving ? t("common.saving") : t(isEdit ? "form.height.edit" : "form.height.save")}
        </FormButton></div>{isEdit && <DeleteIconButton color={colors.height} disabled={saving} onConfirm={remove} />}</div>
      </form>
    </Modal>
  );
}
