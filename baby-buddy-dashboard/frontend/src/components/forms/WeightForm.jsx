import { useState } from "react";
import { api } from "../../api";
import Modal, { FormField, FormInput, FormButton, FormError, DeleteIconButton } from "../Modal";
import FormDiagnostics from "../FormDiagnostics";
import { colors } from "../../utils/colors";
import { useUnits } from "../../utils/units";
import { useLanguage } from "../../utils/i18n";
import { apiErrorTranslationKey } from "../../utils/formValidation";
import { measurementDateInput, measurementInputLimits, measurementPatch } from "../../utils/activityEditing";

const LIMITS = { min: "0.01", max: "30", step: "0.01" };

export default function WeightForm({ childId, entry, onDone, onClose }) {
  const units = useUnits();
  const { t } = useLanguage();
  const isEdit = !!entry;
  const [weight, setWeight] = useState(entry?.weight != null ? String(entry.weight) : "");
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
      await api.deleteWeight(entry.id);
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
    const prepared = measurementPatch(entry, "weight", weight, date);
    if (prepared.error) {
      setFailure({ key: prepared.error, error: prepared.error, fields: [prepared.field] });
      return;
    }
    setSaving(true);
    try {
      const { data } = prepared;
      if (isEdit) {
        if (Object.keys(data).length) await api.updateWeight(entry.id, data);
      } else {
        await api.createWeight({ child: childId, ...data });
      }
      onDone();
    } catch (requestError) {
      setFailure({ error: requestError });
      setSaving(false);
    }
  };

  return (
    <Modal title={t(isEdit ? "form.weight.edit" : "form.weight.add")} onClose={onClose} busy={saving}>
      <form onSubmit={handleSubmit}>
        <FormField label={`${t("activity.weight")} (${units.weight})`}>
          <FormInput
            type="number"
            value={weight}
            onChange={(e) => { setWeight(e.target.value); clearError(); }}
            placeholder="5.0"
            {...measurementInputLimits(entry, "weight", weight, LIMITS)}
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
        <FormDiagnostics error={failure?.error} fields={failure?.fields} activity="weight" operation={failure?.operation ?? (isEdit ? "edit" : "create")} />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}><div style={{ flex: 1 }}><FormButton color={colors.growth} disabled={saving}>
          {saving ? t("common.saving") : t(isEdit ? "form.weight.edit" : "form.weight.save")}
        </FormButton></div>{isEdit && <DeleteIconButton color={colors.growth} disabled={saving} onConfirm={remove} />}</div>
      </form>
    </Modal>
  );
}
