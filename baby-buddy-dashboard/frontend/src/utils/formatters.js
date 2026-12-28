import { localeFor, translate } from "./i18nCore.js";
import { isDirectBreastfeeding, measurableFeedingAmount } from "./feedings.js";
import { isLiquidFeeding } from "./displayUnitPreferences.js";

export function localDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function localDateFromKey(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const date = new Date(year, month - 1, day, 12);
  return localDateKey(date) === value ? date : null;
}

export function localDayWindow(key) {
  const date = localDateFromKey(key);
  if (!date) return null;
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  return { start: start.getTime(), end: end.getTime() };
}

export function growthMeasurementDate(value) {
  if (!value) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? localDateFromKey(value) : new Date(value);
  return date && Number.isFinite(date.getTime()) ? date : null;
}

export function getAge(birthDate, language = "fr", now = new Date()) {
  const birth = growthMeasurementDate(birthDate);
  if (!birth || !Number.isFinite(now.getTime())) return "—";
  // Compare local calendar dates, independently of time zones and 23/25-hour days.
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = Date.UTC(year, month, now.getDate());
  const anniversary = (m) => {
    const lastDay = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
    return Date.UTC(year, m, Math.min(birth.getDate(), lastDay));
  };
  let months = (year - birth.getFullYear()) * 12 + month - birth.getMonth();
  let last = anniversary(month);
  if (today < last) {
    months--;
    last = anniversary(month - 1);
  }
  const days = (today - last) / 86400000;
  if (months < 1)
    return translate("age.days", { count: months < 0 ? 0 : days }, language);
  if (months < 12)
    return translate("age.months", { months, days }, language);
  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;
  return translate("age.years", { years, months: remainingMonths }, language);
}

export function formatElapsed(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function timeAgo(dateStr, language = "fr") {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return translate("time.now", {}, language);
  if (mins < 60) return translate("time.minutesAgo", { count: mins }, language);
  const hours = Math.floor(mins / 60);
  if (hours < 24) return translate("time.hoursAgo", { count: hours }, language);
  const days = Math.floor(hours / 24);
  return translate("time.daysAgo", { count: days }, language);
}

export function formatTime(dateStr, language = "fr") {
  return new Date(dateStr).toLocaleTimeString(localeFor(language), {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function parseDuration(durationStr) {
  if (!durationStr) return 0;
  if (typeof durationStr !== "string") return NaN;
  const duration = /^(?:(\d+) )?(\d+)(?::([0-5]?\d)(?::([0-5]?\d(?:\.\d+)?))?)?$/.exec(durationStr);
  if (!duration) return NaN;
  const [, days = 0, hours, minutes = 0, seconds = 0] = duration;
  return Number(days) * 24 + Number(hours) + Number(minutes) / 60 + Number(seconds) / 3600;
}

export function formatDurationHours(hours, language = "fr") {
  if (!Number.isFinite(hours) || hours < 0) return "—";
  const totalMinutes = Math.round(hours * 60);
  if (totalMinutes < 60) return `${totalMinutes} ${translate("unit.minuteShort", {}, language)}`;
  const wholeHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${wholeHours} ${translate("unit.hourShort", {}, language)}${minutes ? ` ${minutes} ${translate("unit.minuteShort", {}, language)}` : ""}`;
}

export function formatDuration(durationStr, language = "fr") {
  return durationStr ? formatDurationHours(parseDuration(durationStr), language) : "—";
}

export function liquidFeedingAmount(feeding) {
  if (!isLiquidFeeding(feeding)) return 0;
  const amount = measurableFeedingAmount(feeding);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

const HOUR_MS = 60 * 60 * 1000;

function measuredSleepInterval(entry) {
  const start = Date.parse(entry.start);
  if (!Number.isFinite(start)) return null;
  const duration = entry.duration ? parseDuration(entry.duration) : NaN;
  const end = entry.end ? Date.parse(entry.end) : start + duration * HOUR_MS;
  return { start, end: Number.isFinite(end) && end >= start ? end : null };
}

// Clip display rows to the selected local day. Keep the unmodified API record
// for editing and do not duplicate events ending exactly at midnight.
export function sleepEntriesForDay(entries, key) {
  const window = localDayWindow(key);
  if (!window) return [];
  return entries.flatMap((entry) => {
    const interval = measuredSleepInterval(entry);
    if (!interval) return [];
    const { start, end } = interval;
    if (end === null && start >= window.start && start < window.end) {
      return [{ ...entry, _sleepHours: null, _originalEntry: entry }];
    }
    if (end === null || start >= window.end || end < window.start ||
        (end === window.start && start < window.start)) return [];
    const clippedStart = Math.max(start, window.start);
    const clippedEnd = Math.min(end, window.end);
    return [{
      ...entry,
      start: new Date(clippedStart).toISOString(),
      end: new Date(clippedEnd).toISOString(),
      _sleepHours: (clippedEnd - clippedStart) / HOUR_MS,
      _originalEntry: entry,
    }];
  });
}

function sleepHoursByDay(entries, days) {
  const keys = days?.map(day => day.dateStr);
  const sums = new Map((keys || []).map(key => [key, 0]));
  const first = keys?.length ? localDayWindow(keys[0]).start : -Infinity;
  const last = keys?.length ? localDayWindow(keys.at(-1)).end : Infinity;
  for (const entry of entries) {
    const interval = measuredSleepInterval(entry);
    if (!interval) continue;
    const start = Math.max(interval.start, first);
    const end = Math.min(interval.end ?? interval.start, last);
    if (end <= start) continue;
    let sliceStart = start;
    while (sliceStart < end) {
      const key = localDateKey(sliceStart);
      const sliceEnd = Math.min(end, localDayWindow(key).end);
      if (sliceEnd <= sliceStart) break;
      sums.set(key, (sums.get(key) || 0) + (sliceEnd - sliceStart) / HOUR_MS);
      sliceStart = sliceEnd;
    }
  }
  return sums;
}

function positiveSafeId(value) {
  const id = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function deductMilk(bottle, amount) {
  const deducted = Math.min(bottle.remaining, amount);
  bottle.remaining -= deducted;
  bottle.deducted += deducted;
  return deducted;
}

export function applyMilkWasteToFeedings(feedings = [], milkWaste = [], { history = feedings } = {}) {
  const feedingKey = (entry) => positiveSafeId(entry.id) ?? entry;
  const childId = (entry) => positiveSafeId(entry.child?.id ?? entry.child);
  const legacyKey = (child, date) => (child ?? "") + ":" + localDateKey(date);

  // Allocate against complete history, with freshly loaded visible entries taking priority.
  const allFeedings = new Map();
  for (const entry of history) allFeedings.set(feedingKey(entry), entry);
  for (const entry of feedings) allFeedings.set(feedingKey(entry), entry);
  const bottles = new Map();
  for (const [key, entry] of allFeedings) {
    const amount = measurableFeedingAmount(entry);
    if (entry.type !== "breast milk" || entry.method !== "bottle" || !Number.isFinite(amount) || amount <= 0) continue;
    bottles.set(key, { entry, child: childId(entry), remaining: amount, deducted: 0, order: bottles.size });
  }

  const legacyByDay = new Map();
  for (const waste of milkWaste) {
    const amount = Number(waste?.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const child = childId(waste);
    if (Object.hasOwn(waste, "feeding_id")) {
      // Null or invalid links deliberately do not enter the legacy date allocator.
      const id = waste.feeding_id;
      const target = Number.isSafeInteger(id) && id > 0 ? bottles.get(id) : null;
      if (target && child !== null && target.child === child) deductMilk(target, amount);
      continue;
    }

    if (!waste.time) continue;
    const date = new Date(waste.time);
    const timestamp = date.getTime();
    if (!Number.isFinite(timestamp)) continue;
    const key = legacyKey(child, date);
    if (!legacyByDay.has(key)) legacyByDay.set(key, { candidates: [], wastes: [] });
    legacyByDay.get(key).wastes.push({ timestamp, amount });
  }

  if (legacyByDay.size) {
    for (const bottle of bottles.values()) {
      const time = bottle.entry.end || bottle.entry.start;
      if (bottle.remaining <= 0 || !time) continue;
      const date = new Date(time);
      const timestamp = date.getTime();
      if (!Number.isFinite(timestamp)) continue;
      legacyByDay.get(legacyKey(bottle.child, date))?.candidates.push({ timestamp, bottle });
    }
    for (const { candidates, wastes } of legacyByDay.values()) {
      if (!candidates.length) continue;
      // Sweep through the day once. Newest preceding bottles are on top;
      // ties keep the original bottle order, as in the legacy sort.
      candidates.sort((left, right) => left.timestamp - right.timestamp || right.bottle.order - left.bottle.order);
      wastes.sort((left, right) => left.timestamp - right.timestamp);
      const available = [];
      let next = 0;
      for (const waste of wastes) {
        while (next < candidates.length && candidates[next].timestamp <= waste.timestamp) {
          available.push(candidates[next++].bottle);
        }
        let remaining = waste.amount;
        while (remaining > 0 && available.length) {
          const bottle = available.at(-1);
          remaining -= deductMilk(bottle, remaining);
          if (bottle.remaining <= 0) available.pop();
        }
      }
    }
  }

  return feedings.map((entry) => {
    const bottle = bottles.get(feedingKey(entry));
    const allocation = bottle?.entry === entry ? bottle : null;
    return {
      ...entry,
      _originalEntry: entry,
      _originalAmount: entry.amount,
      _milkWasteAmount: allocation?.deducted ?? 0,
      amount: isDirectBreastfeeding(entry) ? null : (allocation?.remaining ?? (entry.amount == null ? entry.amount : Number(entry.amount || 0))),
    };
  });
}

export function toFeedingTimeline(feedings, volumeUnit = "mL", language = "fr", formatEntryVolume) {
  const methodLabels = {
    bottle: translate("feeding.method.bottle", {}, language),
    "left breast": translate("feeding.method.leftBreast", {}, language),
    "right breast": translate("feeding.method.rightBreast", {}, language),
    "both breasts": translate("feeding.method.bothBreasts", {}, language),
    "parent fed": translate("feeding.method.parentFed", {}, language),
    "self fed": translate("feeding.method.selfFed", {}, language),
  };
  const typeLabels = {
    "breast milk": translate("feeding.type.breastMilk", {}, language),
    "fortified breast milk": translate("feeding.type.fortifiedBreastMilk", {}, language),
    formula: translate("feeding.type.formula", {}, language),
    "solid food": translate("feeding.type.solidFood", {}, language),
  };

  const formatAmount = (amount, entry) => formatEntryVolume?.(amount, entry) ??
    (typeof volumeUnit === "function" ? volumeUnit(amount) : `${amount} ${volumeUnit}`);
  return feedings.map((f) => {
    const amount = liquidFeedingAmount(f);
    const hasAmount = isLiquidFeeding(f) && !isDirectBreastfeeding(f) && (f.amount != null || f._originalAmount != null);
    const method = methodLabels[f.method] || f.method;
    const type = typeLabels[f.type] || f.type;
    const description = f.type === "solid food" && !isDirectBreastfeeding(f)
      ? [type, method].filter(Boolean).join(" · ") : method || type || "";
    const wasteLabel = Number(f._milkWasteAmount || 0) > 0 ? ` · ${translate("feeding.wasteSuffix", { amount: formatAmount(f._milkWasteAmount, f) }, language)}` : "";
    return {
      time: formatTime(f.end || f.start, language),
      label: `${hasAmount ? formatAmount(amount, f) : ""} ${description}${wasteLabel}`.trim() || translate("activity.feeding", {}, language),
      detail: timeAgo(f.end || f.start, language),
      amount,
      type: f.type,
      method: f.method,
      entry: f._originalEntry || f,
    };
  });
}

export function toDiaperTimeline(changes, language = "fr") {
  return changes.map((c) => ({
    time: formatTime(c.time, language),
    type: c.solid && c.wet ? "both" : c.solid ? "solid" : "wet",
    ago: timeAgo(c.time, language),
    color: c.color,
    entry: c,
  }));
}

export function toSleepBlocks(sleepEntries, language = "fr") {
  return sleepEntries.map((s) => {
    const interval = measuredSleepInterval(s);
    const hours = Object.hasOwn(s, "_sleepHours") ? s._sleepHours
      : interval?.end != null ? (interval.end - interval.start) / HOUR_MS : null;
    return {
      start: formatTime(s.start, language),
      end: s.end ? formatTime(s.end, language) : translate("common.ongoing", {}, language),
      duration: hours ?? 0,
      knownDuration: hours != null,
      nap: s.nap,
      entry: s._originalEntry || s,
    };
  });
}

export function toNoteTimeline(notes, language = "fr") {
  return notes.map((n) => ({
    time: formatTime(n.time, language),
    text: n.note,
    ago: timeAgo(n.time, language),
    entry: n,
  }));
}

export function toGrowthSeries(entries, valueKey, language = "fr") {
  return entries
    .map(entry => ({ entry, date: growthMeasurementDate(entry.date) }))
    .filter(item => item.date)
    .sort((a, b) => a.date - b.date)
    .map(({ entry, date }) => ({
      timestamp: date.getTime(),
      date: date.toLocaleDateString(localeFor(language), {
        month: "short",
        day: "numeric",
      }),
      [valueKey]: parseFloat(entry[valueKey]),
      entry,
    }));
}

export function formatGrowthTick(timestamp, language = "fr") {
  return new Date(timestamp).toLocaleDateString(localeFor(language), {
    month: "short",
    day: "numeric",
  });
}

function getLast7Days() {
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const result = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    result.push({
      label: dayNames[d.getDay()],
      dateStr: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    });
  }
  return result;
}

function entryDateStr(dateVal) {
  const d = new Date(dateVal);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function aggregateByDayOfWeek(entries, valueKey, dateKey = "start") {
  const days = getLast7Days();
  const sums = {};
  days.forEach((d) => (sums[d.dateStr] = 0));
  entries.forEach((e) => {
    const key = entryDateStr(e[dateKey] || e.time || e.date);
    if (key in sums) sums[key] += parseFloat(e[valueKey] || 0);
  });
  return days.map((d) => ({ day: d.label, amount: Math.round(sums[d.dateStr]) }));
}

export function aggregateSleepByDay(entries) {
  const days = getLast7Days();
  const sums = {};
  days.forEach((d) => (sums[d.dateStr] = 0));
  entries.forEach((e) => {
    const key = entryDateStr(e.start);
    if (key in sums) sums[key] += parseDuration(e.duration);
  });
  return days.map((d) => ({ day: d.label, hours: Math.round(sums[d.dateStr] * 10) / 10 }));
}

export function aggregateTummyByDay(entries) {
  const days = getLast7Days();
  const sums = {};
  days.forEach((d) => (sums[d.dateStr] = 0));
  entries.forEach((e) => {
    const key = entryDateStr(e.start);
    if (key in sums) sums[key] += parseDuration(e.duration) * 60;
  });
  return days.map((d) => ({ day: d.label, minutes: Math.round(sums[d.dateStr]) }));
}

export function aggregateByPeriod(entries, kind, period = "week", subtractEntries = [], language = "fr") {
  const days = { day: 1, week: 7, month: 30, halfyear: 183, year: 365 }[period] || 7;
  const source = Array.isArray(entries) ? entries : [];
  if (kind === "sleep") {
    return dailySleepTotals(source, period === "all" ? null : days, language, { trim: false })
      .map(({ date: day, dateKey, hours }) => ({ day, dateKey, amount: 0, hours, minutes: 0 }));
  }
  const subtractions = Array.isArray(subtractEntries) ? subtractEntries : [];
  const amountOf = kind === "feeding" ? liquidFeedingAmount : measurableFeedingAmount;
  if (period === "all") {
    const totals = new Map();
    const totalFor = (entry) => {
      const key = entryDateStr(entry.start || entry.time || entry.date);
      if (!totals.has(key)) totals.set(key, { amount: 0, deducted: 0, hours: 0, minutes: 0 });
      return totals.get(key);
    };
    for (const entry of source) {
      const total = totalFor(entry);
      const duration = parseDuration(entry.duration);
      total.amount += amountOf(entry);
      total.hours += duration;
      total.minutes += duration * 60;
    }
    for (const entry of subtractions) totalFor(entry).deducted += Number(entry.amount || 0);

    const label = new Intl.DateTimeFormat(localeFor(language), { day: "2-digit", month: "short" });
    return [...totals.keys()].sort().map((dateKey) => {
      const { amount, deducted, hours, minutes } = totals.get(dateKey);
      const date = new Date(`${dateKey}T12:00:00`);
      return { day: Number.isFinite(date.getTime()) ? label.format(date) : date.toLocaleDateString(localeFor(language)), dateKey, amount: Math.max(0, amount - deducted), hours, minutes };
    });
  }
  const result = getLastNDays(days, language);
  const sums = Object.fromEntries(result.map((d) => [d.dateStr, { amount: 0, hours: 0, minutes: 0 }]));
  source.forEach((e) => { const key = entryDateStr(e.start || e.time || e.date); if (!sums[key]) return; const duration = parseDuration(e.duration) || 0; sums[key].amount += amountOf(e); sums[key].hours += duration; sums[key].minutes += duration * 60; });
  subtractions.forEach((e) => { const key = entryDateStr(e.start || e.time || e.date); if (sums[key]) sums[key].amount -= Number(e.amount || 0); });
  return result.map((d) => ({ day: d.label, dateKey: d.dateStr, amount: Math.max(0, Math.round(sums[d.dateStr].amount)), hours: Math.round(sums[d.dateStr].hours * 10) / 10, minutes: Math.round(sums[d.dateStr].minutes) }));
}

function getLastNDays(n, language = "fr") {
  const result = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const month = d.toLocaleDateString(localeFor(language), { month: "short", day: "numeric" });
    result.push({
      label: month,
      dateStr: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    });
  }
  return result;
}

export function dailyFeedingTotals(entries, numDays = 30, subtractEntries = [], language = "fr") {
  if (numDays == null) {
    const sums = new Map();
    entries.forEach((entry) => {
      const key = entryDateStr(entry.start || entry.time || entry.date);
      sums.set(key, (sums.get(key) || 0) + measurableFeedingAmount(entry));
    });
    subtractEntries.forEach((entry) => {
      const key = entryDateStr(entry.time || entry.start || entry.date);
      sums.set(key, (sums.get(key) || 0) - parseFloat(entry.amount || 0));
    });
    return [...sums.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, amount]) => ({
        date: new Date(`${key}T12:00:00`).toLocaleDateString(localeFor(language), { month: "short", day: "numeric" }),
        dateKey: key,
        amount: Math.max(0, Math.round(amount)),
      }));
  }
  const days = getLastNDays(numDays, language);
  const sums = {};
  days.forEach((d) => (sums[d.dateStr] = 0));
  entries.forEach((e) => {
    const key = entryDateStr(e.start || e.time || e.date);
    if (key in sums) sums[key] += measurableFeedingAmount(e);
  });
  subtractEntries.forEach((e) => {
    const key = entryDateStr(e.time || e.start || e.date);
    if (key in sums) sums[key] -= parseFloat(e.amount || 0);
  });
  const result = days.map((d) => ({ date: d.label, dateKey: d.dateStr, amount: Math.max(0, Math.round(sums[d.dateStr])) }));
  const firstNonZero = result.findIndex((d) => d.amount > 0);
  return firstNonZero > 0 ? result.slice(firstNonZero) : result;
}

// A fully refused bottle is a measurement of zero, unlike a missing volume.
export function growthFeedingAmount(entry) {
  if (!isLiquidFeeding(entry) || isDirectBreastfeeding(entry)) return null;
  const original = entry._originalAmount ?? entry.amount;
  if (entry.amount == null || String(original).trim() === "") return null;
  const amount = Number(entry.amount);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export function growthFeedingVolume(series, period) {
  const measured = series.filter(point => point.amount != null);
  if (!measured.length) return null;
  const total = measured.reduce((sum, point) => sum + point.amount, 0);
  return period === "day" ? total : Math.round(total / measured.length);
}

export function chartTooltipItems(payload, showZeroAmount = false) {
  return payload.filter(item => item.value != null && (
    Number(item.value) !== 0 || payload.length === 1 || (showZeroAmount && item.dataKey === "amount")
  ));
}

export function dailyFeedingGrowthTotals(entries, numDays = 30, language = "fr") {
  const dateOf = entry => entryDateStr(entry.start || entry.time || entry.date);
  const days = numDays == null
    ? [...new Set(entries.map(dateOf).filter(Boolean))].sort().map(dateStr => ({
      dateStr,
      label: new Date(`${dateStr}T12:00:00`).toLocaleDateString(localeFor(language), { month: "short", day: "numeric" }),
    }))
    : getLastNDays(numDays, language);
  const totals = new Map(days.map(day => [day.dateStr, {
    date: day.label, dateKey: day.dateStr, amount: null, directCount: 0, solidCount: 0,
  }]));
  for (const entry of entries) {
    const current = totals.get(dateOf(entry));
    if (!current) continue;
    const amount = growthFeedingAmount(entry);
    if (amount != null) current.amount = (current.amount ?? 0) + amount;
    else if (isDirectBreastfeeding(entry)) current.directCount += 1;
    else if (entry.type === "solid food") current.solidCount += 1;
  }
  const result = [...totals.values()];
  for (const day of result) {
    if (day.amount != null) day.amount = Math.round(day.amount);
  }
  const firstActivity = result.findIndex((day) => day.amount != null || day.directCount > 0 || day.solidCount > 0);
  return firstActivity > 0 ? result.slice(firstActivity) : result;
}

export function getEntriesForDay(entries, dayLabel, dateKey = "start") {
  const days = getLast7Days();
  const targetDay = days.find((d) => d.label === dayLabel);
  if (!targetDay) return [];

  return entries.filter((e) => {
    const key = entryDateStr(e[dateKey] || e.time || e.date);
    return key === targetDay.dateStr;
  });
}

export function getEntriesForDate(entries, dateLabel, dateKey = "start") {
  const targetDate = dateLabel; // Already in format like "Jan 15"
  return entries.filter((e) => {
    const entryDate = new Date(e[dateKey] || e.time || e.date);
    const formattedDate = entryDate.toLocaleDateString([], {
      month: "short",
      day: "numeric",
    });
    return formattedDate === targetDate;
  });
}

export function getEntriesForDateKey(entries, targetDateKey, dateField = "start") {
  if (!targetDateKey) return [];
  return entries.filter((entry) =>
    entryDateStr(entry[dateField] || entry.time || entry.date) === targetDateKey
  );
}

export function dailySleepTotals(entries, numDays = 30, language = "fr", { trim = true } = {}) {
  const days = numDays == null ? null : getLastNDays(numDays, language);
  const sums = sleepHoursByDay(entries, days);
  if (!days) {
    return [...sums]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, hours]) => ({
        date: new Date(`${key}T12:00:00`).toLocaleDateString(localeFor(language), { month: "short", day: "numeric" }),
        dateKey: key,
        hours,
      }));
  }
  const result = days.map((d) => ({ date: d.label, dateKey: d.dateStr, hours: sums.get(d.dateStr) || 0 }));
  const firstNonZero = result.findIndex((d) => d.hours > 0);
  return trim && firstNonZero > 0 ? result.slice(firstNonZero) : result;
}

export function dailyTummyTotals(entries, numDays = 30, language = "fr") {
  if (numDays == null) {
    const sums = new Map();
    entries.forEach((entry) => {
      const key = entryDateStr(entry.start);
      sums.set(key, (sums.get(key) || 0) + parseDuration(entry.duration) * 60);
    });
    return [...sums.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, minutes]) => ({
        date: new Date(`${key}T12:00:00`).toLocaleDateString(localeFor(language), { month: "short", day: "numeric" }),
        dateKey: key,
        minutes: Math.round(minutes),
      }));
  }
  const days = getLastNDays(numDays, language);
  const sums = {};
  days.forEach((day) => (sums[day.dateStr] = 0));
  entries.forEach((entry) => {
    const key = entryDateStr(entry.start);
    if (key in sums) sums[key] += parseDuration(entry.duration) * 60;
  });
  const result = days.map((day) => ({ date: day.label, dateKey: day.dateStr, minutes: Math.round(sums[day.dateStr]) }));
  const firstNonZero = result.findIndex((day) => day.minutes > 0);
  return firstNonZero > 0 ? result.slice(firstNonZero) : result;
}
