import { useState } from "react";
import { useLanguage } from "../utils/i18n";
import { formDiagnosticText } from "../utils/formDiagnostics.js";

const release = typeof __BABY_BUDDY_VERSION__ === "string" ? __BABY_BUDDY_VERSION__ : undefined;

export default function FormDiagnostics(props) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(null);
  const text = formDiagnosticText({ ...props, version: release }, t);
  if (!text) return null;
  const prefix = "form.feeding.diagnostics.";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied({ text, key: "copied" });
    } catch {
      setCopied({ text, key: "copyUnavailable" });
    }
  };
  return (
    <details className="form-diagnostics">
      <summary>{t(prefix + "title")}</summary>
      <pre>{text}</pre>
      <button type="button" className="toggle-btn" onClick={copy}>{t(prefix + "copy")}</button>
      {copied?.text === text && <p role="status">{t(prefix + copied.key)}</p>}
    </details>
  );
}
