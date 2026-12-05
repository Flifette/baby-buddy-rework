import { useId } from "react";
import { DISPLAY_SOURCES, DISPLAY_TARGETS } from "../utils/displayUnitPreferences.js";
import { useLanguage } from "../utils/i18n";

export default function DisplayUnitSettings({ preferences, onChange }) {
  const { t } = useLanguage();
  const id = useId();
  const nameOf = (unit) => t(`settings.units.option.${unit}`);

  return (
    <div>
      <p className="display-unit-help">{t("settings.units.help")}</p>
      {Object.keys(DISPLAY_TARGETS).map((kind) => {
        const { target = "", source = "" } = preferences[kind] || {};
        const measure = t(`settings.units.measure.${kind}`);
        return (
          <div className="display-unit-setting" key={kind}>
            <label className="display-unit-row">
              <span>{measure}</span>
              <select
                className="form-input"
                aria-label={t("settings.units.displayFor", { measure })}
                value={target}
                onChange={(event) => onChange(kind, "target", event.target.value)}
              >
                <option value="">{t("settings.units.original")}</option>
                {DISPLAY_TARGETS[kind].map((unit) => <option key={unit} value={unit}>{nameOf(unit)}</option>)}
              </select>
            </label>
            {(target || source) && (
              <>
                <label className="display-unit-row display-unit-source">
                  <span>{t("settings.units.source")}</span>
                  <select
                    className="form-input"
                    aria-label={t("settings.units.sourceFor", { measure })}
                    aria-describedby={`${id}-${kind}`}
                    value={source}
                    onChange={(event) => onChange(kind, "source", event.target.value)}
                  >
                    <option value="">{t("settings.units.unknown")}</option>
                    {DISPLAY_SOURCES[kind].map((unit) => <option key={unit} value={unit}>{nameOf(unit)}</option>)}
                  </select>
                </label>
                <p className="display-unit-help" id={`${id}-${kind}`} aria-live="polite">
                  {t(!source ? (kind === "volume" ? "settings.units.confirmMl" : "settings.units.confirmSource")
                    : target ? "settings.units.sourceConfirmed" : "settings.units.sourceOriginal")}
                </p>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
