import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useLanguage } from "./i18n.jsx";
import {
  createDisplayUnits, DISPLAY_UNIT_STORAGE_KEY, normalizeDisplayPreferences, parseDisplayPreferences,
} from "./displayUnitPreferences.js";

export const DisplayUnitsContext = createContext(Object.freeze({}));

export function useDisplayUnitSettings() {
  const [preferences, setPreferences] = useState(() => {
    try { return parseDisplayPreferences(localStorage.getItem(DISPLAY_UNIT_STORAGE_KEY)); }
    catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem(DISPLAY_UNIT_STORAGE_KEY, JSON.stringify(preferences)); }
    catch { /* The preference still works for the open session. */ }
  }, [preferences]);
  function change(kind, field, value) {
    setPreferences((current) => normalizeDisplayPreferences({
      ...current,
      [kind]: { ...current[kind], [field]: value },
    }));
  }
  return { preferences, change };
}

export function useDisplayUnits() {
  const preferences = useContext(DisplayUnitsContext);
  const { locale } = useLanguage();
  return useMemo(() => createDisplayUnits(preferences, locale), [preferences, locale]);
}
