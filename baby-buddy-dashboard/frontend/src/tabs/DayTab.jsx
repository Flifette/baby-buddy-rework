import { useMemo, useState } from "react";
import { Icons } from "../components/Icons";
import { colors } from "../utils/colors";
import { useLanguage } from "../utils/i18n";
import { isDirectBreastfeeding, measurableFeedingAmount } from "../utils/feedings";
import { useDisplayUnits } from "../utils/displayUnits";
import { isLiquidFeeding } from "../utils/displayUnitPreferences";
import { useUnits } from "../utils/units";
import { applyMilkWasteToFeedings, formatDurationHours, formatTime, localDateFromKey, localDateKey, sleepEntriesForDay } from "../utils/formatters";
const TYPES = {
  feeding: ["feeding", colors.feeding, Icons.Bottle],
  pumping: ["pumping", colors.pumping, Icons.Pump],
  milkWaste: ["milkWaste", colors.milkWaste, Icons.BottleOff],
  sleep: ["sleep", colors.sleep, Icons.Moon],
  diaper: ["diaperSingle", colors.diaper, Icons.Droplet],
  tummy: ["tummy", colors.tummy, Icons.BabyCrawl],
  temp: ["temperature", colors.temp, Icons.Temp],
  weight: ["weight", colors.growth, Icons.Weight],
  height: ["height", colors.height, Icons.Ruler],
  note: ["note", colors.note, Icons.StickyNote],
};

const displayMeasurement = (displayUnits, kind, value, legacyUnit) =>
  displayUnits.format(kind, value) ?? `${value ?? "—"} ${legacyUnit}`;

export default function DayTab({ day, onDayChange, loading = false, unavailable = false, feedings = [], stockFeedings = feedings, pumping = [], milkWaste = [], milkWasteHistory = milkWaste, changes = [], sleepEntries = [], tummyTimes = [], temperatures = [], weights = [], heights = [], notes = [], onEditEntry }) {
  const { language, locale, t } = useLanguage();
  const units = useUnits();
  const displayUnits = useDisplayUnits();
  const [hovered, setHovered] = useState(null);
  const selected = localDateKey(day);
  const todayKey = localDateKey(new Date());
  const events = useMemo(() => [
    ...applyMilkWasteToFeedings(feedings, milkWasteHistory, { history: stockFeedings }).map((e) => {
      const amount = measurableFeedingAmount(e);
      let text = t("activity.feeding");
      if (isDirectBreastfeeding(e)) text = t("day.directBreastfeeding");
      else if (isLiquidFeeding(e)) {
        const format = (value) => displayMeasurement(displayUnits, "volume", value, units.volume);
        if (e._milkWasteAmount > 0) text = t("day.feedingConsumedOffered", { consumed: format(amount), offered: format(e._originalAmount) });
        else if (amount > 0) text = format(amount);
      } else if (e.type === "solid food") text = t("feeding.type.solidFood");
      return { ...e, activityType: "feeding", at: e.start, text };
    }),
    ...pumping.map((e) => ({ ...e, activityType: "pumping", at: e.start, text: e.amount ? displayMeasurement(displayUnits, "volume", e.amount, units.volume) : t("activity.pumping") })),
    ...milkWaste.map((e) => ({ ...e, activityType: "milkWaste", at: e.time, text: e.amount ? displayMeasurement(displayUnits, "volume", e.amount, units.volume) : t("activity.milkWaste") })),
    ...changes.map((e) => ({ ...e, activityType: "diaper", at: e.time, text: e.wet && e.solid ? t("day.wetSolid") : e.wet ? t("day.wet") : t("day.solid") })),
    ...sleepEntriesForDay(sleepEntries, selected).map((e) => ({ ...e, activityType: "sleep", at: e.start, text: formatDurationHours(e._sleepHours, language) })),
    ...tummyTimes.map((e) => ({ ...e, activityType: "tummy", at: e.start, text: t("activity.tummy") })),
    ...temperatures.map((e) => ({ ...e, activityType: "temp", at: e.time, text: displayMeasurement(displayUnits, "temperature", e.temperature ?? e.value, units.temp) })),
    ...weights.map((e) => ({ ...e, activityType: "weight", at: localDateFromKey(e.date) || e.date, text: displayMeasurement(displayUnits, "weight", e.weight ?? e.value, units.weight) })),
    ...heights.map((e) => ({ ...e, activityType: "height", at: localDateFromKey(e.date) || e.date, text: displayMeasurement(displayUnits, "length", e.height ?? e.value, units.length) })),
    ...notes.map((e) => ({ ...e, activityType: "note", at: e.time, text: e.note || t("activity.note") })),
  ].filter((e) => e.at && localDateKey(e.at) === selected).sort((a, b) => new Date(a.at) - new Date(b.at)), [selected, feedings, stockFeedings, pumping, milkWaste, milkWasteHistory, changes, sleepEntries, tummyTimes, temperatures, weights, heights, notes, language, t, units, displayUnits]);

  const shift = (amount) => {
    const candidate = new Date(day.getFullYear(), day.getMonth(), day.getDate() + amount, 12);
    if (localDateKey(candidate) <= todayKey) onDayChange(candidate);
  };

  const selectDay = (event) => {
    const candidate = localDateFromKey(event.target.value);
    if (candidate && event.target.value <= todayKey) onDayChange(candidate);
  };

  return (
    <div className="day-page fade-in">
      <div className="day-header"><div><h2>{t("nav.day")}</h2><span>{t("day.subtitle")}</span></div><Icons.Activity /></div>
      <div className="day-controls">
        <button type="button" onClick={() => shift(-1)} aria-label={t("day.previousDate")}>‹</button>
        <label className="day-date-picker" title={t("day.chooseDate")}>
          <Icons.Calendar />
          <strong>{day.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })}</strong>
          <input type="date" value={selected} max={todayKey} onChange={selectDay} aria-label={t("day.chooseDate")} />
        </label>
        <button type="button" onClick={() => shift(1)} disabled={selected >= todayKey} aria-label={t("day.nextDate")}>›</button>
        <button type="button" className="day-today" disabled={selected === todayKey} onClick={() => onDayChange(new Date())}>{t("common.today")}</button>
      </div>
      <div className="day-timeline">
        {events.length ? events.map((event, index) => {
          const [labelKey, color, Icon] = TYPES[event.activityType] || TYPES.note;
          const label = t(`activity.${labelKey}`);
          const eventKey = `${event.activityType}-${event.id || index}`;
          const side = index % 2 === 0 ? "left" : "right";
          const eventTime = event.activityType === "weight" || event.activityType === "height" ? "—" : formatTime(event.at, language);
          const tooltip = `${label} · ${eventTime} · ${event.text}`;
          return (
            <div className={`day-event day-event-${side}`} key={eventKey}>
              <div className="day-event-center">
                <span className="day-event-time">{eventTime}</span>
                <span className="day-event-dot" style={{ "--day-color": color }}><Icon /></span>
              </div>
              <div className={`day-event-content day-event-content-${side}`}>
                <span className="day-event-branch" style={{ "--day-color": color }} />
                <button className="day-event-card" style={{ "--day-color": color }} onMouseEnter={() => setHovered(eventKey)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(eventKey)} onBlur={() => setHovered(null)} onClick={() => onEditEntry?.(event.activityType, event._originalEntry || event)}>
                  <strong>{label}</strong><span>{event.text}</span>
                </button>
                {hovered === eventKey && <div className="day-event-tooltip" role="tooltip">{tooltip}</div>}
              </div>
            </div>
          );
        }) : <div className="day-empty" role="status">{t(loading ? "common.loading" : unavailable ? "common.dataUnavailable" : "day.noActivity")}</div>}
      </div>
    </div>
  );
}
