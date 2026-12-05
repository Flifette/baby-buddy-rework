import { useState } from "react";
import { api } from "../../api";
import Modal, { FormField, FormInput, FormButton, FormError, DeleteIconButton } from "../Modal";
import FormDiagnostics from "../FormDiagnostics";
import { colors } from "../../utils/colors";
import { useUnits } from "../../utils/units";
import { useLanguage } from "../../utils/i18n";
import { apiErrorTranslationKey } from "../../utils/formValidation";
import { measurementInputLimits, measurementPatch } from "../../utils/activityEditing";

const LIMITS = { min: "30", max: "45", step: "0.1" };

export default function TemperatureForm({ childId, entry, onDone, onClose }) {
  const units = useUnits();
  const { t } = useLanguage();
  const isEdit = !!entry;
  const [temp, setTemp] = useState(entry?.temperature != null ? String(entry.temperature) : "");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState(null);
  const clearError = () => setFailure(null);
  const error = failure && t(failure.key ?? apiErrorTranslationKey(failure.error));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    clearError();
    const prepared = measurementPatch(entry, "temperature", temp);
    if (prepared.error) {
      setFailure({ key: prepared.error, error: prepared.error, fields: [prepared.field] });
      return;
    }
    setSaving(true);
    try {
      // Neither edit nor create specifies a time: unchanged reads retain it
      // on edits, and Baby Buddy still supplies the timestamp on creation.
      if (isEdit) {
        if (Object.keys(prepared.data).length) await api.updateTemperature(entry.id, prepared.data);
      } else {
        await api.createTemperature({ child: childId, ...prepared.data });
      }
      onDone();
    } catch (requestError) {
      setFailure({ error: requestError });
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!entry?.id || saving) return;
    clearError();
    setSaving(true);
    try {
      await api.deleteTemperature(entry.id);
      onDone();
    } catch (requestError) {
      setFailure({ error: requestError, operation: "delete" });
      setSaving(false);
    }
  };

  return (
    <Modal title={t(isEdit ? "form.temperature.edit" : "form.temperature.add")} onClose={onClose} busy={saving}>
      <form onSubmit={handleSubmit}>
        <FormField label={`${t("activity.temperature")} (${units.temp})`}>
          <FormInput
            type="number"
            value={temp}
            onChange={(e) => { setTemp(e.target.value); clearError(); }}
            placeholder="36.6"
            {...measurementInputLimits(entry, "temperature", temp, LIMITS)}
            autoFocus
            required
          />
        </FormField>
        <FormError>{error}</FormError>
        <FormDiagnostics error={failure?.error} fields={failure?.fields} activity="temperature" operation={failure?.operation ?? (isEdit ? "edit" : "create")} />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}><div style={{ flex: 1 }}><FormButton color={colors.temp} disabled={saving}>
          {saving ? t("common.saving") : t(isEdit ? "form.temperature.edit" : "form.temperature.save")}
        </FormButton></div>{isEdit && <DeleteIconButton color={colors.temp} disabled={saving} onConfirm={remove} />}</div>
      </form>
    </Modal>
  );
}
