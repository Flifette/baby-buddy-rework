import { useId, useState } from "react";
import { api } from "../../api";
import Modal, { FormField, FormSelect, FormInput, FormButton, FormError, DeleteIconButton } from "../Modal";
import FormDiagnostics from "../FormDiagnostics";
import { colors } from "../../utils/colors";
import { useUnits } from "../../utils/units";
import { useLanguage } from "../../utils/i18n";
import { feedingApiErrorInfo } from "../../utils/formValidation";
import { feedingDiagnosticContext } from "../../utils/feedingDiagnostics";
import {
  feedingAmountForPayload, feedingPatchPayload, isDirectBreastfeeding, shiftFeedingEndExactly,
  toFeedingLocalDatetime, validateFeedingTiming,
} from "../../utils/feedings";

const TYPES = [
  { value: "breast milk", key: "feeding.type.breastMilk" },
  { value: "formula", key: "feeding.type.formula" },
  { value: "fortified breast milk", key: "feeding.type.fortifiedBreastMilk" },
  { value: "solid food", key: "feeding.type.solidFood" },
];

const METHODS = [
  { value: "bottle", key: "feeding.method.bottle" },
  { value: "left breast", key: "feeding.method.leftBreast" },
  { value: "right breast", key: "feeding.method.rightBreast" },
  { value: "both breasts", key: "feeding.method.bothBreasts" },
  { value: "parent fed", key: "feeding.method.parentFed" },
  { value: "self fed", key: "feeding.method.selfFed" },
];

export default function FeedingForm({ childId, timerId, timerError, onTimerStopped, entry, onDone, onClose }) {
  const units = useUnits();
  const { t } = useLanguage();
  const typeOptions = TYPES.map((option) => ({ ...option, label: t(option.key) }));
  const methodOptions = METHODS.map((option) => ({ ...option, label: t(option.key) }));
  const isEdit = !!entry;
  const [type, setType] = useState(entry?.type || "breast milk");
  const [method, setMethod] = useState(entry?.method || "bottle");
  const [amount, setAmount] = useState(entry?.amount != null ? String(entry.amount) : "");
  const [{ originalStart, originalEnd }] = useState(() => {
    const now = new Date();
    return {
      originalStart: toFeedingLocalDatetime(entry?.start ? new Date(entry.start) : new Date(now.getTime() - 15 * 60 * 1000)),
      originalEnd: toFeedingLocalDatetime(entry?.end ? new Date(entry.end) : now),
    };
  });
  const [start, setStart] = useState(originalStart);
  const [end, setEnd] = useState(originalEnd);
  const [shiftedEnd, setShiftedEnd] = useState(null);
  const [notes, setNotes] = useState(entry?.notes || "");
  const [saving, setSaving] = useState(false);
  const [issue, setIssue] = useState(null);
  const [restored, setRestored] = useState(false);
  const sessionLost = issue?.key === "form.error.ingressSession";
  const errorId = useId();
  const clearIssue = () => {
    if (!sessionLost) setIssue(null);
    setRestored(false);
  };
  const fieldError = (field) => issue?.fields.includes(field) ? {
    "aria-invalid": true,
    "aria-describedby": errorId,
    style: { boxShadow: "inset 0 0 0 1px #EF4444" },
  } : {};
  const directBreastfeeding = isDirectBreastfeeding(method);
  const remove = async () => {
    if (!entry?.id || saving) return;
    clearIssue();
    setSaving(true);
    try {
      await api.deleteFeeding(entry.id);
      onDone();
    } catch (requestError) {
      setIssue({ ...feedingApiErrorInfo(requestError), diagnostic: feedingDiagnosticContext("delete", "request") });
      setSaving(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || timerError) return;
    if (sessionLost) {
      // Only Home Assistant can renew Ingress. Check access without replaying
      // the write, and keep the draft until a separate, explicit submission.
      setSaving(true);
      try {
        const config = await api.getConfig({ cache: "no-store" });
        if (typeof config?.demo_mode === "boolean") {
          setIssue(null);
          setRestored(true);
        }
      } catch (error) {
        if (error.code === "ingress_forbidden") setIssue(feedingApiErrorInfo(error));
      } finally {
        setSaving(false);
      }
      return;
    }
    clearIssue();
    const draft = { type, method, amount, start, end, notes, originalStart, originalEnd, shiftedEnd };
    const operation = isEdit ? "edit" : timerId ? "timer" : "create";
    const timing = validateFeedingTiming(entry, draft, timerId);
    if (timing.error) {
      setIssue({
        key: timing.error, fields: timing.field ? [timing.field] : [], status: null,
        diagnostic: feedingDiagnosticContext(operation, "form"),
      });
      return;
    }
    let diagnostic = feedingDiagnosticContext(operation, "request");
    setSaving(true);
    try {
      if (isEdit) {
        const data = feedingPatchPayload(entry, draft, timing);
        if (Object.keys(data).length > 0) {
          diagnostic = feedingDiagnosticContext(operation, "request", { payload: data, entry });
          await api.updateFeeding(entry.id, data);
        }
      } else {
        const data = { type, method, amount: feedingAmountForPayload(method, amount) };
        if (notes.trim()) data.notes = notes.trim();
        data.child = childId;
        if (timerId) {
          data.timer = timerId;
        } else {
          Object.assign(data, timing.dates);
        }
        diagnostic = feedingDiagnosticContext(operation, "request", { payload: data });
        await api.createFeeding(data);
      }
      onDone();
    } catch (requestError) {
      const info = feedingApiErrorInfo(requestError);
      if (timerId && info.key === "form.error.timerStopped") onTimerStopped();
      setIssue({ ...info, diagnostic });
      setSaving(false);
    }
  };

  return (
    <Modal title={t(isEdit ? "form.feeding.edit" : "form.feeding.add")} onClose={onClose} busy={saving}>
      <form onSubmit={handleSubmit}>
        <FormField label={t("form.feeding.type")}>
          <FormSelect options={typeOptions} value={type} {...fieldError("type")} onChange={(e) => { setType(e.target.value); clearIssue(); }} />
        </FormField>
        <FormField label={t("form.feeding.method")}>
          <FormSelect options={methodOptions} value={method} {...fieldError("method")} onChange={(e) => {
            const nextMethod = e.target.value;
            setMethod(nextMethod);
            if (isDirectBreastfeeding(nextMethod)) setAmount("");
            clearIssue();
          }} />
        </FormField>
        {directBreastfeeding ? (
          <div style={{ margin: "-2px 0 14px", color: "var(--text-muted)", fontSize: 12, lineHeight: 1.4 }}>
            {t("form.feeding.directBreastfeedingHint")}
          </div>
        ) : (
          <FormField label={type === "solid food" ? t("common.quantity") : `${t("common.quantity")} (${units.volume})`}>
            <FormInput type="number" value={amount} {...fieldError("amount")} onChange={(e) => { setAmount(e.target.value); clearIssue(); }} min="1" step="1" required />
          </FormField>
        )}
        {(isEdit || !timerId) && (
          <>
            <FormField label={t("common.start")}>
              <FormInput
                type="datetime-local"
                value={start}
                {...fieldError("start")}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setStart(nextStart);
                  if (isEdit) {
                    const shifted = nextStart === originalStart ? null : shiftFeedingEndExactly(entry, nextStart);
                    setShiftedEnd(shifted);
                    if (shifted || nextStart === originalStart) setEnd(shifted?.local ?? originalEnd);
                  }
                  clearIssue();
                }}
                required
              />
            </FormField>
            <FormField label={t("common.end")}>
              <FormInput
                type="datetime-local"
                value={end}
                {...fieldError("end")}
                onChange={(e) => { setEnd(e.target.value); setShiftedEnd(null); clearIssue(); }}
                required
              />
            </FormField>
          </>
        )}
        <FormField label={t("common.note")}>
          <FormInput
            type="text"
            value={notes}
            onChange={(e) => { setNotes(e.target.value); clearIssue(); }}
            placeholder={t("common.optional")}
          />
        </FormField>
        {(timerError || issue) && <div id={errorId}><FormError>{t(timerError || issue.key)}</FormError></div>}
        {restored && !timerError && <p role="status">{t("form.feeding.sessionRestored")}</p>}
        <FormDiagnostics details={issue} activity="feeding" />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}><div style={{ flex: 1 }}><FormButton color={colors.feeding} disabled={saving || !!timerError}>
          {sessionLost ? t(saving ? "form.feeding.checkingSession" : "form.feeding.checkSession")
            : saving ? t("common.saving") : t(isEdit ? "form.feeding.editAction" : "form.feeding.save")}
        </FormButton></div>{isEdit && <DeleteIconButton color={colors.feeding} disabled={saving || sessionLost} onConfirm={remove} />}</div>
      </form>
    </Modal>
  );
}
