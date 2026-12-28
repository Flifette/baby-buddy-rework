import test from "node:test";
import assert from "node:assert/strict";

import {
  feedingAmountForPayload,
  isDirectBreastfeeding,
  measurableFeedingAmount,
} from "../baby-buddy-dashboard/frontend/src/utils/feedings.js";
import {
  aggregateByPeriod,
  applyMilkWasteToFeedings,
  chartTooltipItems,
  dailyFeedingGrowthTotals,
  dailyFeedingTotals,
  growthFeedingAmount,
  growthFeedingVolume,
  localDateKey,
  toFeedingTimeline,
} from "../baby-buddy-dashboard/frontend/src/utils/formatters.js";

const directMethods = ["left breast", "right breast", "both breasts"];

test("les repas au sein n’ont jamais de quantité mesurable", () => {
  directMethods.forEach((method) => {
    assert.equal(isDirectBreastfeeding(method), true);
    assert.equal(measurableFeedingAmount({ method, amount: 120 }), 0);
  });
  assert.equal(isDirectBreastfeeding("bottle"), false);
  assert.equal(measurableFeedingAmount({ method: "bottle", amount: 120 }), 120);
  assert.equal(feedingAmountForPayload("left breast", "120"), null);
  assert.equal(feedingAmountForPayload("bottle", "80"), 80);
});

test("une ancienne quantité au sein est ignorée dans les totaux et les graphiques", () => {
  const entries = [
    { start: "2026-08-08T08:00:00", method: "left breast", amount: 120 },
    { start: "2026-08-08T12:00:00", type: "breast milk", method: "bottle", amount: 80 },
  ];

  assert.equal(aggregateByPeriod(entries, "feeding", "all")[0].amount, 80);
  assert.equal(dailyFeedingTotals(entries, null)[0].amount, 80);
});

test("la croissance compte les allaitements au sein sans leur inventer de volume", () => {
  const entries = [
    { start: "2026-08-08T08:00:00", method: "left breast", amount: null },
    { start: "2026-08-08T10:00:00", method: "right breast", amount: 120 },
    { start: "2026-08-08T12:00:00", type: "breast milk", method: "bottle", amount: 80 },
    { start: "2026-08-09T08:00:00", method: "both breasts", amount: null },
  ];

  const series = dailyFeedingGrowthTotals(entries, null, "fr");
  assert.deepEqual(series.map(({ dateKey, amount, directCount }) => ({ dateKey, amount, directCount })), [
    { dateKey: "2026-08-08", amount: 80, directCount: 2 },
    { dateKey: "2026-08-09", amount: null, directCount: 1 },
  ]);
});

test("la croissance garde les biberons entièrement refusés dans la moyenne, sans inventer des jours à zéro", () => {
  const date = new Date();
  const start = (daysAgo, hour = 12) => new Date(
    date.getFullYear(), date.getMonth(), date.getDate() - daysAgo, hour,
  ).toISOString();
  const bottle = { child: 1, method: "bottle", type: "breast milk", amount: 100 };
  const meals = [
    { ...bottle, id: 1, start: start(5) },
    { ...bottle, id: 2, start: start(4), method: "left breast" },
    { ...bottle, id: 3, start: start(3), method: "parent fed", type: "solid food" },
    { ...bottle, id: 4, start: start(2), amount: null },
    { ...bottle, id: 5, start: start(0), amount: 40 },
    { ...bottle, id: 6, start: start(0, 14), amount: "60" },
  ];
  const net = amount => applyMilkWasteToFeedings(meals, [{ child: 1, time: start(5, 13), feeding_id: 1, amount }]);
  const refused = net(100);
  for (const [period, days] of [["week", 7], ["month", 30], ["halfyear", 183], ["year", 365], ["all", null]]) {
    const series = dailyFeedingGrowthTotals(refused, days);
    assert.equal(series[0].dateKey, localDateKey(start(5)));
    assert.deepEqual(series.map(day => day.amount), days == null
      ? [0, null, null, null, 100] : [0, null, null, null, null, 100]);
    assert.equal(growthFeedingVolume(series, period), 50);
    assert.equal(growthFeedingVolume(dailyFeedingGrowthTotals(net(99), days), period), 51);
  }
  assert.equal(meals[0].amount, 100);
});

test("en vue Jour, zéro mesuré reste un point et le total additionne les biberons de la journée", () => {
  const bottle = { method: "bottle", type: "formula" };
  const points = [null, undefined, "", " ", "invalid", -1, 0, "40", 60]
    .map(amount => ({ amount: growthFeedingAmount({ ...bottle, amount }) }));
  assert.deepEqual(points.map(point => point.amount), [null, null, null, null, null, null, 0, 40, 60]);
  assert.equal(growthFeedingVolume(points.slice(0, 6), "day"), null);
  assert.equal(growthFeedingVolume(points.slice(0, 7), "day"), 0);
  assert.equal(growthFeedingVolume(points, "day"), 100);
  assert.equal(growthFeedingVolume([{ amount: null }, { amount: 0 }], "week"), 0);
});

test("l’infobulle de croissance affiche aussi les 0 mL mesurés les jours de tétée", () => {
  const bottle = { dataKey: "amount", value: 0 };
  const direct = { dataKey: "directCount", value: 2 };
  const payload = [bottle, direct, { dataKey: "solidCount", value: 0 }];
  assert.deepEqual(chartTooltipItems(payload, true), [bottle, direct]);
  assert.deepEqual(chartTooltipItems([{ ...bottle, value: null }, direct], true), [direct]);
  assert.deepEqual(chartTooltipItems(payload), [direct]);
});

test("le lait non bu ne s’applique qu’au biberon et l’allaitement reste sans volume", () => {
  const feedings = [
    { id: 1, start: "2026-08-08T08:00:00", end: "2026-08-08T08:20:00", type: "breast milk", method: "left breast", amount: 120 },
    { id: 2, start: "2026-08-08T09:00:00", end: "2026-08-08T09:20:00", type: "breast milk", method: "bottle", amount: 80 },
  ];
  const adjusted = applyMilkWasteToFeedings(feedings, [
    { time: "2026-08-08T09:30:00", amount: 20 },
  ]);

  assert.equal(adjusted[0].amount, null);
  assert.equal(adjusted[0]._milkWasteAmount, 0);
  assert.equal(adjusted[1].amount, 60);
  assert.equal(adjusted[1]._milkWasteAmount, 20);
});

test("la timeline affiche le côté mais jamais une quantité pour le sein", () => {
  const feeding = { start: "2026-08-08T08:00:00", method: "right breast", amount: 120 };
  const french = toFeedingTimeline([feeding], "mL", "fr")[0];
  const english = toFeedingTimeline([feeding], "mL", "en")[0];

  assert.equal(french.label, "Sein droit");
  assert.equal(english.label, "Right breast");
  assert.equal(french.amount, 0);
  assert.equal(english.amount, 0);
});

test("la timeline formate un volume selon son entrée sans changer le repas à modifier", () => {
  const bottle = { id: 1, start: "2026-08-08T08:00:00", type: "formula", method: "bottle", amount: 60 };
  const adjustedBottle = { ...bottle, amount: 45, _originalEntry: bottle, _originalAmount: 60, _milkWasteAmount: 15 };
  const solids = { id: 2, start: "2026-08-08T09:00:00", type: "solid food", method: "parent fed", amount: 40 };
  const fallback = (...args) => {
    assert.equal(args.length, 1, "The existing formatter still receives only the amount");
    return `${args[0]} mL`;
  };
  const formatted = toFeedingTimeline([adjustedBottle, solids], fallback, "en", (amount, entry) =>
    entry.type === "formula" ? `${amount / 30} fl oz` : null);

  assert.equal(formatted[0].label, "1.5 fl oz Bottle · 0.5 fl oz uneaten");
  assert.equal(formatted[0].entry, bottle);
  assert.equal(formatted[0].amount, 45);
  assert.equal(bottle.amount, 60);
  assert.equal(formatted[1].label, "Solid food · Parent fed");
  assert.equal(formatted[1].amount, 0);
  assert.equal(formatted[1].entry, solids);
});
