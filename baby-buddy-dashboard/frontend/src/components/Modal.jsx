import { Children, cloneElement, isValidElement, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icons } from "./Icons";
import { useLanguage } from "../utils/i18n";

const TEMPORAL_INPUT_TYPES = new Set(["date", "datetime-local", "time", "month", "week"]);

export default function Modal({ title, children, onClose, busy = false, portal = false }) {
  const { t } = useLanguage();
  const dialog = useRef(null);
  const trigger = useRef(typeof document !== "undefined" ? document.activeElement : null);
  useLayoutEffect(() => {
    const previousFocus = trigger.current;
    if (!dialog.current?.contains(document.activeElement)) dialog.current?.focus({ preventScroll: true });
    return () => {
      if (previousFocus?.isConnected && typeof previousFocus.focus === "function") {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, []);
  useLayoutEffect(() => {
    // Disabling the focused submit button can move focus to the document body.
    // Don't take it away from a confirmation dialog opened on top of this one.
    const active = document.activeElement;
    if (!active?.closest('[aria-modal="true"]') && !dialog.current?.contains(active)) {
      dialog.current?.focus({ preventScroll: true });
    }
  }, [busy]);

  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (!busy) onClose?.();
    }
    if (event.key !== "Tab") return;
    event.stopPropagation();
    const focusable = [...event.currentTarget.querySelectorAll("a[href], button, input, select, textarea, summary, [tabindex]")]
      .filter(el => el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length > 0);
    const active = document.activeElement;
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !focusable.includes(active) || (event.shiftKey ? active === first : active === last)) {
      event.preventDefault();
      ((event.shiftKey ? last : first) || dialog.current)?.focus();
    }
  };
  const content = (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.6)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: 20,
      }}
      onClick={(event) => { if (!busy && event.target === event.currentTarget) onClose?.(); }}
    >
      <div
        role="dialog"
        ref={dialog}
        tabIndex={-1}
        aria-modal="true"
        aria-label={title}
        aria-busy={busy}
        style={{
          background: "var(--card-bg)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          width: "100%",
          maxWidth: 400,
          maxHeight: "100%",
          overflowY: "auto",
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 20px",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <span style={{ fontSize: 15, fontWeight: 600, color: "var(--text)" }}>
            {title}
          </span>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label={t("common.close")}
            title={t("common.close")}
            style={{
              background: "none",
              border: "none",
              color: "var(--text-muted)",
              cursor: busy ? "default" : "pointer",
              padding: 4,
            }}
          >
            <Icons.X />
          </button>
        </div>
        <div style={{ padding: "20px", minWidth: 0 }}>{children}</div>
      </div>
    </div>
  );
  return portal && typeof document !== "undefined" ? createPortal(content, document.body) : content;
}

export function FormField({ label, children }) {
  const labelId = useId();
  const contents = Children.toArray(children);
  const control = contents.length === 1 && isValidElement(contents[0]) ? contents[0] : null;
  const hasControl = control && [FormInput, FormSelect, "input", "select", "textarea"].includes(control.type);
  const controlId = hasControl ? control.props.id ?? labelId : undefined;
  const Label = hasControl ? "label" : "span";
  return (
    <div className="form-field" role={hasControl ? undefined : "group"} aria-labelledby={hasControl ? undefined : labelId} style={{ marginBottom: 14 }}>
      <Label
        id={hasControl ? undefined : labelId}
        htmlFor={controlId}
        style={{
          display: "block",
          fontSize: 12,
          fontWeight: 500,
          color: "var(--text-muted)",
          marginBottom: 6,
          textTransform: "uppercase",
          letterSpacing: "0.03em",
        }}
      >
        {label}
      </Label>
      {hasControl ? cloneElement(control, { id: controlId }) : children}
    </div>
  );
}

export function FormError({ children }) {
  if (!children) return null;
  return (
    <div role="alert" style={{ marginBottom: 14, padding: "10px 12px", borderRadius: 9, border: "1px solid #EF444466", background: "#EF444418", color: "#FCA5A5", fontSize: 13, lineHeight: 1.4 }}>
      {children}
    </div>
  );
}

export function FormInput({ type = "text", className = "", onInvalid, onInput, ...props }) {
  const { language, t } = useLanguage();
  const isTemporal = TEMPORAL_INPUT_TYPES.has(type);
  const handleInvalid = (event) => {
    const input = event.currentTarget;
    input.setCustomValidity("");
    const validity = input.validity;
    const key = validity.valueMissing
      ? "form.validation.required"
      : validity.rangeUnderflow
        ? "form.validation.minimum"
        : validity.rangeOverflow
          ? "form.validation.maximum"
          : validity.stepMismatch
            ? "form.validation.step"
            : validity.typeMismatch || validity.badInput
              ? "form.validation.invalid"
              : "form.validation.invalid";
    input.setCustomValidity(t(key));
    onInvalid?.(event);
  };
  const handleInput = (event) => {
    event.currentTarget.setCustomValidity("");
    onInput?.(event);
  };
  const input = (
    <input
      type={type}
      className={`form-input ${className}`.trim()}
      lang={props.lang || language}
      onInvalid={handleInvalid}
      onInput={handleInput}
      {...props}
      style={{
        width: "100%",
        minWidth: 0,
        maxWidth: "100%",
        boxSizing: "border-box",
        display: "block",
        padding: "10px 12px",
        borderRadius: isTemporal ? 0 : 10,
        border: isTemporal ? "none" : "1px solid var(--border)",
        background: isTemporal ? "transparent" : "var(--bg)",
        color: "var(--text)",
        fontSize: 14,
        fontFamily: "inherit",
        outline: "none",
        ...props.style,
      }}
    />
  );
  if (!isTemporal) return input;
  return (
    <div
      className="temporal-input-frame"
      style={{
        width: "100%",
        minWidth: 0,
        maxWidth: "100%",
        boxSizing: "border-box",
        overflow: "hidden",
        borderRadius: 10,
        border: "1px solid var(--border)",
        background: "var(--bg)",
      }}
    >
      {input}
    </div>
  );
}

export function FormSelect({ options, ...props }) {
  const { language } = useLanguage();
  return (
    <select
      lang={props.lang || language}
      {...props}
      style={{
        width: "100%",
        minWidth: 0,
        maxWidth: "100%",
        boxSizing: "border-box",
        display: "block",
        padding: "10px 12px",
        borderRadius: 10,
        border: "1px solid var(--border)",
        background: "var(--bg)",
        color: "var(--text)",
        fontSize: 14,
        fontFamily: "inherit",
        outline: "none",
        ...props.style,
      }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function FormButton({ children, color, type = "submit", onPointerDown, ...props }) {
  const prepareSubmit = (event) => {
    if (type === "submit" && event.pointerType === "touch") {
      event.preventDefault();
      const form = event.currentTarget.form;
      if (document.activeElement instanceof HTMLElement && document.activeElement !== event.currentTarget) {
        document.activeElement.blur();
      }
      form?.requestSubmit(event.currentTarget);
    }
    onPointerDown?.(event);
  };
  return (
    <button
      type={type}
      onPointerDown={prepareSubmit}
      {...props}
      style={{
        width: "100%",
        padding: "12px 20px",
        borderRadius: 12,
        border: "none",
        background: color || "#F59E0B",
        color: "#000",
        fontSize: 14,
        fontWeight: 700,
        cursor: "pointer",
        touchAction: "manipulation",
        fontFamily: "inherit",
        transition: "opacity 0.2s",
        ...props.style,
      }}
    >
      {children}
    </button>
  );
}

export function DeleteIconButton({ color = "#EF4444", onConfirm, disabled = false }) {
  const [confirm, setConfirm] = useState(false);
  const { t } = useLanguage();
  return <>
    <button type="button" aria-label={t("common.delete")} title={t("common.delete")} disabled={disabled} onClick={() => setConfirm(true)} style={{ border: "none", background: `${color}18`, color, borderRadius: 10, width: 42, height: 42, display: "grid", placeItems: "center", cursor: "pointer" }}><Icons.Trash /></button>
    {confirm && (
      <Modal title={t("common.deleteTitle")} onClose={() => setConfirm(false)} portal>
        <p style={{ color: "var(--text-muted)", fontSize: 13 }}>{t("common.deletePermanent")}</p>
        <div style={{ display: "flex", gap: 10, marginTop: 18, justifyContent: "flex-end" }}>
          <button type="button" className="toggle-btn" onClick={() => setConfirm(false)}>{t("common.cancel")}</button>
          <button type="button" className="toggle-btn" style={{ background: color, color: "#fff" }}
            onClick={() => { setConfirm(false); onConfirm?.(); }}>{t("common.delete")}</button>
        </div>
      </Modal>
    )}
  </>;
}
