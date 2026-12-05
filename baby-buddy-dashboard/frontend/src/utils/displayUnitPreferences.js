import { isDirectBreastfeeding } from "./feedings.js";

export const DISPLAY_UNIT_STORAGE_KEY = "baby-buddy-display-units";

export const DISPLAY_TARGETS = Object.freeze({
  weight: Object.freeze(["kg", "lb"]),
  length: Object.freeze(["cm", "in"]),
  temperature: Object.freeze(["c", "f"]),
  volume: Object.freeze(["ml", "fl-oz"]),
});

// The dashboard's milk-waste store and stock calculations use mL. Do not
// reinterpret those amounts as ounces or mix storage units in the balance.
export const DISPLAY_SOURCES = Object.freeze({
  ...DISPLAY_TARGETS,
  volume: Object.freeze(["ml"]),
});

export const DISPLAY_UNIT_SYMBOLS = Object.freeze({
  kg: "kg", lb: "lb", cm: "cm", in: "in", c: "°C", f: "°F", ml: "mL", "fl-oz": "fl oz",
});

export function normalizeDisplayPreferences(preferences) {
  const result = {};
  for (const kind of Object.keys(DISPLAY_TARGETS)) {
    const choice = preferences?.[kind];
    if (!choice) continue;
    const source = DISPLAY_SOURCES[kind].includes(choice.source) ? choice.source : "";
    const target = DISPLAY_TARGETS[kind].includes(choice.target) ? choice.target : "";
    if (source || target) result[kind] = { source, target };
  }
  return result;
}

export function parseDisplayPreferences(serialized) {
  try {
    return normalizeDisplayPreferences(JSON.parse(serialized));
  } catch {
    return {};
  }
}

const LB_IN_KG = 0.45359237;
const IN_IN_CM = 2.54;
const US_FL_OZ_IN_ML = 29.5735295625;

function converted(kind, value, source, target) {
  if (source === target) return value;
  switch (kind) {
    case "weight": return source === "kg" ? value / LB_IN_KG : value * LB_IN_KG;
    case "length": return source === "cm" ? value / IN_IN_CM : value * IN_IN_CM;
    case "temperature": return source === "c" ? value * 9 / 5 + 32 : (value - 32) * 5 / 9;
    case "volume": return value / US_FL_OZ_IN_ML;
    default: return value;
  }
}

function numericValue(value) {
  if ((typeof value !== "number" && typeof value !== "string") ||
      (typeof value === "string" && !value.trim())) return NaN;
  return Number(value);
}

export function createDisplayUnits(preferences, locale) {
  const units = normalizeDisplayPreferences(preferences);
  const decimals = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const originalNumber = new Intl.NumberFormat(locale, { maximumFractionDigits: 20 });
  const choiceFor = (kind) => {
    const choice = units[kind];
    if (!choice?.source) return null;
    return choice.target ? choice : { source: choice.source, target: choice.source };
  };
  const unit = (kind) => DISPLAY_UNIT_SYMBOLS[choiceFor(kind)?.target] ?? null;
  const convert = (kind, value) => {
    const choice = choiceFor(kind);
    if (!choice) return value;
    const input = numericValue(value);
    return Number.isFinite(input) ? converted(kind, input, choice.source, choice.target) : value;
  };
  const number = (kind, value) => {
    const choice = choiceFor(kind);
    if (!choice) return null;
    const input = numericValue(value);
    if (!Number.isFinite(input)) return "—";
    const displayValue = converted(kind, input, choice.source, choice.target);
    if (!Number.isFinite(displayValue)) return "—";
    return (choice.source === choice.target ? originalNumber : decimals).format(displayValue || 0);
  };
  const format = (kind, value) => {
    const text = number(kind, value);
    return text == null || text === "—" ? text : text + " " + unit(kind);
  };
  return { unit, convert, number, format };
}

const LIQUID_TYPES = new Set(["breast milk", "fortified breast milk", "formula"]);

export function isLiquidFeeding(entry) {
  return LIQUID_TYPES.has(entry?.type);
}

export function canDisplayFeedingVolume(entries) {
  return entries.every((entry) => {
    const measured = Number(entry?._originalAmount ?? entry?.amount);
    return !(measured > 0) || isLiquidFeeding(entry) || isDirectBreastfeeding(entry);
  });
}
