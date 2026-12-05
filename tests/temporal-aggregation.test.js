import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import {
  aggregateByPeriod,
  applyMilkWasteToFeedings,
  dailyFeedingGrowthTotals,
  formatDuration,
  toFeedingTimeline,
} from "../baby-buddy-dashboard/frontend/src/utils/formatters.js";

const formatters = new URL("../baby-buddy-dashboard/frontend/src/utils/formatters.js", import.meta.url);
const refresh = new URL("../baby-buddy-dashboard/frontend/src/utils/babyDataRefresh.js", import.meta.url);

function inZone(zone, source) {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    env: { ...process.env, TZ: zone }, encoding: "utf8",
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test("sleep uses real elapsed hours on both sides of local midnight and clock changes", () => {
  const result = inZone("Europe/Paris", `
    import { dailySleepTotals, localDayWindow, sleepEntriesForDay, toSleepBlocks } from ${JSON.stringify(formatters.href)};
    const spring = { start: "2026-03-28T22:00:00Z", end: "2026-03-29T02:00:00Z", duration: "03:00:00" };
    const autumn = { start: "2026-10-24T21:00:00Z", end: "2026-10-25T03:00:00Z", duration: "06:00:00" };
    const [day] = sleepEntriesForDay([spring], "2026-03-29");
    const windowHours = (key) => { const { end, start } = localDayWindow(key); return (end - start) / 3600000; };
    console.log(JSON.stringify({
      totals: dailySleepTotals([spring, autumn], null).map(({dateKey, hours}) => [dateKey, hours]),
      day: [day.start, day.end, day._sleepHours],
      canEditOriginal: toSleepBlocks([day])[0].entry === spring,
      windows: [windowHours("2026-03-29"), windowHours("2026-10-25")],
      endedAtMidnight: sleepEntriesForDay([{start: "2026-03-28T20:00:00Z", end: "2026-03-28T23:00:00Z"}], "2026-03-29").length,
    }));
  `);
  assert.deepEqual(result, {
    totals: [["2026-03-28", 1], ["2026-03-29", 3], ["2026-10-24", 1], ["2026-10-25", 5]],
    day: ["2026-03-28T23:00:00.000Z", "2026-03-29T02:00:00.000Z", 3],
    canEditOriginal: true,
    windows: [23, 25],
    endedAtMidnight: 0,
  });
});

test("day and week reads include sleeps that started before the first local midnight", () => {
  const result = inZone("Europe/Paris", `
    import { createSectionReads } from ${JSON.stringify(refresh.href)};
    const now = new Date("2026-12-05T10:00:00Z");
    const answers = [];
    for (const [tab, period] of [["day", "day"], ["growth", "day"], ["overview", "week"]]) {
      const readApi = { getSleep: async ({end_min, start_max, start_min}) => {
        answers.push([tab, end_min, start_max ?? null, start_min ?? null]); return [];
      }};
      const scope = createSectionReads(readApi, 42, period, tab, "2026-12-05", now);
      await scope.reads.find(section => section.key === "sleepEntries").read();
    }
    console.log(JSON.stringify(answers));
  `);
  assert.deepEqual(result, [
    ["day", "2026-12-04T23:00:00.000Z", "2026-12-05T22:59:59.999999Z", null],
    ["growth", "2026-12-04T23:00:00.000Z", "2026-12-05T22:59:59.999999Z", null],
    ["overview", "2026-11-28T23:00:00.000Z", null, null],
  ]);
});

test("date-only growth measurements stay on their recorded calendar date west of UTC", () => {
  const result = inZone("America/Sao_Paulo", `
    import { growthMeasurementDate, localDateKey, localDayWindow, toGrowthSeries } from ${JSON.stringify(formatters.href)};
    const record = { date: "2026-12-05", weight: 6.2 };
    const [point] = toGrowthSeries([record], "weight", "en");
    console.log(JSON.stringify({
      key: localDateKey(point.timestamp),
      label: point.date,
      displayableOnDay: growthMeasurementDate(record.date).getTime() >= localDayWindow(record.date).start,
    }));
  `);
  assert.deepEqual(result, { key: "2026-12-05", label: "Dec 5", displayableOnDay: true });
});

test("Django day-prefixed durations retain all hours and malformed durations render as unknown", () => {
  assert.equal(formatDuration("1 00:00:00", "en"), "24 h");
  assert.equal(formatDuration("1 02:30:00.125000", "en"), "26 h 30 min");
  assert.equal(formatDuration("invalid", "en"), "—");
});

test("mixed activity counts stay visible without adding solids to liquid volume", () => {
  const start = "2026-12-05T12:00:00Z";
  const meals = [
    { id: 1, child: 7, type: "breast milk", method: "bottle", amount: 100, start },
    { id: 2, child: 7, type: "formula", method: "bottle", amount: 50, start },
    { id: 3, child: 7, type: "solid food", method: "parent fed", amount: 60, start },
    { id: 4, child: 7, type: "breast milk", method: "left breast", amount: 200, start },
  ];
  const net = applyMilkWasteToFeedings(meals, [{ child: 7, amount: 20, feeding_id: 1, time: "2026-12-06T09:00:00Z" }]);
  assert.equal(aggregateByPeriod(net, "feeding", "all")[0].amount, 130);
  const { amount, solidCount, directCount } = dailyFeedingGrowthTotals(net, null)[0];
  assert.deepEqual({ amount, solidCount, directCount }, { amount: 130, solidCount: 1, directCount: 1 });
  const solidTimeline = toFeedingTimeline(net, "mL", "en")[2];
  assert.equal(solidTimeline.entry, meals[2]);
  assert.match(solidTimeline.label, /Solid food/);
  assert.doesNotMatch(solidTimeline.label, /mL/);
});
