import { useState } from "react";
import { api } from "../../api";
import Modal, { FormField, FormSelect, FormInput, FormButton, FormError, DeleteIconButton } from "../Modal";
import FormDiagnostics from "../FormDiagnostics";
import { colors } from "../../utils/colors";
import { useUnits } from "../../utils/units";
import { useLanguage } from "../../utils/i18n";
import { apiErrorTranslationKey } from "../../utils/formValidation";
import { formatLocalDatetimeInput } from "../../utils/datetime";
import { parsePumpingNote, preparePumpingTiming, pumpingPatchPayload } from "../../utils/pumping";
import { measurementInputLimits, shiftActivityEndExactly } from "../../utils/activityEditing";

const AMOUNT_LIMITS = { min: "1", step: "1" };

export default function PumpingForm({ childId, entry, onDone, onClose }) {
  const units = useUnits();
  const { t } = useLanguage();
  const operation = entry?.id ? "edit" : "create";
  const [{ originalStart, originalEnd, parsedNote }] = useState(() => {
    const now = Date.now();
    return {
      originalStart: formatLocalDatetimeInput(new Date(entry?.start ?? now - 900000)),
      originalEnd: formatLocalDatetimeInput(new Date(entry?.end ?? now)),
      parsedNote: parsePumpingNote(entry?.notes),
    };
  });
  const [amount, setAmount] = useState(entry?.amount != null ? String(entry.amount) : "");
  const [side, setSide] = useState(parsedNote.side);
  const [start, setStart] = useState(originalStart);
  const [end, setEnd] = useState(originalEnd);
  const [shiftedEnd, setShiftedEnd] = useState(null);
  const [notes, setNotes] = useState(parsedNote.note);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState(null);
  const clearError = () => setFailure(null);
  const error = failure && t(failure.key ?? apiErrorTranslationKey(failure.error));

  const serializedNotes = () => {
    const sideLabel = { left: t("breast.left"), right: t("breast.right"), both: t("breast.both") }[side];
    return `${t("form.pumping.notePrefix")} : ${sideLabel}${notes.trim() ? ` — ${notes.trim()}` : ""}`;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    clearError();
    const draft = {
      amount, side, start, end, notes, originalStart, originalEnd, shiftedEnd,
      originalSide: parsedNote.side, originalNotes: parsedNote.note, serializedNotes: serializedNotes(),
    };
    const timing = preparePumpingTiming(entry, draft);
    if (timing.error) {
      setFailure({ key: timing.error, error: timing.error, fields: [timing.field] });
      return;
    }
    setSaving(true);
    try {
      if (entry?.id) {
        const data = pumpingPatchPayload(entry, draft, timing);
        if (Object.keys(data).length > 0) await api.updatePumping(entry.id, data);
      } else {
        await api.createPumping({
          child: childId,
          amount: Number(amount),
          ...timing.dates,
          notes: draft.serializedNotes,
        });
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
      await api.deletePumping(entry.id);
      onDone();
    } catch (requestError) {
      setFailure({ error: requestError, operation: "delete" });
      setSaving(false);
    }
  };

  const sides = [
    { value: "left", label: t("breast.left") },
    { value: "right", label: t("breast.right") },
    { value: "both", label: t("breast.both") },
  ];

  return (
    <Modal title={t(entry ? "form.pumping.edit" : "form.pumping.add")} onClose={onClose} busy={saving}>
      <form onSubmit={submit}>
        <FormField label={`${t("common.quantity")} (${units.volume})`}>
          <FormInput type="number" {...measurementInputLimits(entry, "amount", amount, AMOUNT_LIMITS)} value={amount} onChange={(event) => { setAmount(event.target.value); clearError(); }} required autoFocus />
        </FormField>
        <FormField label={t("form.pumping.breast")}>
          <FormSelect options={sides} value={side} onChange={(event) => { setSide(event.target.value); clearError(); }} />
        </FormField>
        <FormField label={t("common.start")}>
          <FormInput type="datetime-local" value={start} onChange={(event) => {
            const nextStart = event.target.value;
            setStart(nextStart);
            if (entry?.id) {
              const shifted = nextStart === originalStart ? null : shiftActivityEndExactly(entry, nextStart, { allowEqual: true });
              setShiftedEnd(shifted);
              if (shifted || nextStart === originalStart) setEnd(shifted?.local ?? originalEnd);
            }
            clearError();
          }} required />
        </FormField>
        <FormField label={t("common.end")}>
          <FormInput type="datetime-local" value={end} onChange={(event) => { setEnd(event.target.value); setShiftedEnd(null); clearError(); }} required />
        </FormField>
        <FormField label={t("common.note")}>
          <FormInput value={notes} onChange={(event) => { setNotes(event.target.value); clearError(); }} placeholder={t("common.optional")} />
        </FormField>
        <FormError>{error}</FormError>
        <FormDiagnostics error={failure?.error} fields={failure?.fields} activity="pumping" operation={failure?.operation ?? operation} />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <div style={{ flex: 1 }}><FormButton color={colors.pumping} disabled={saving}>{saving ? t("common.saving") : t(entry ? "form.saveChanges" : "form.pumping.save")}</FormButton></div>
          {entry?.id && <DeleteIconButton color={colors.pumping} disabled={saving} onConfirm={remove} />}
        </div>
      </form>
    </Modal>
  );
}
