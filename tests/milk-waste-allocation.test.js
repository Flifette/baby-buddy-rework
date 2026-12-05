import assert from "node:assert/strict";
import test from "node:test";

import { applyMilkWasteToFeedings } from "../baby-buddy-dashboard/frontend/src/utils/formatters.js";
import { calculateCurrentMilkStock } from "../baby-buddy-dashboard/frontend/src/utils/milkStock.js";

const bottle = (id, end, amount, child = 1) => ({
  id, child, type: "breast milk", method: "bottle", start: end, end, amount,
});
const balances = (entries) => entries.map(({ id, amount, _milkWasteAmount }) => [id, amount, _milkWasteAmount]);

test("un lien reste rattaché au même biberon par-delà minuit et dans chaque période", () => {
  const before = bottle(1, "2026-07-11T23:55:00", 80, { id: 1 });
  const after = bottle(2, "2026-07-12T00:05:00", 60);
  const history = [after, before];
  const waste = [{ child: { id: "1" }, feeding_id: 1, time: "2026-07-12T00:10:00", amount: 25 }];

  assert.deepEqual(balances(applyMilkWasteToFeedings(history, waste)), [[2, 60, 0], [1, 55, 25]]);
  assert.deepEqual(balances(applyMilkWasteToFeedings([before], waste, { history })), [[1, 55, 25]]);
  assert.deepEqual(balances(applyMilkWasteToFeedings([after], waste, { history })), [[2, 60, 0]]);
  assert.equal(applyMilkWasteToFeedings([before], waste, { history })[0]._originalEntry, before);
});

test("lien supprimé, invalide, indépendant ou refusé : aucun repli sur la date", () => {
  const end = "2026-07-11T09:00:00";
  const breastMilk = bottle(1, end, 75);
  const formula = { ...bottle(2, end, 60), type: "formula" };
  const direct = { ...bottle(3, end, 55), method: "left breast" };
  const otherChild = bottle(4, end, 45, 2);
  const empty = bottle(5, end, 0);
  const waste = [null, 999, 0, "1", 1.5, true, undefined, 2, 3, 4, 5].map((feeding_id) => ({
    child: 1, amount: 10, time: "2026-07-11T09:30:00", feeding_id,
  }));
  waste.push({ feeding_id: 1, amount: 10, time: "2026-07-11T09:30:00" });

  assert.deepEqual(balances(applyMilkWasteToFeedings([breastMilk, formula, direct, otherChild, empty], waste)), [
    [1, 75, 0], [2, 60, 0], [3, null, 0], [4, 45, 0], [5, 0, 0],
  ]);
});

test("les quantités liées sont prioritaires et leur excédent n’affecte pas les autres repas", () => {
  const earlier = bottle(1, "2026-07-11T08:00:00", 80);
  const later = bottle(2, "2026-07-11T10:00:00", 25);
  const waste = [
    { child: 1, time: "2026-07-11T11:00:00", amount: 10 },
    { child: 1, time: "2026-07-11T12:00:00", amount: 15, feeding_id: 2 },
    { child: 1, time: "2026-07-11T12:30:00", amount: 70, feeding_id: 2 },
  ];

  assert.deepEqual(balances(applyMilkWasteToFeedings([earlier, later], waste)), [[1, 70, 10], [2, 0, 25]]);
});

test("l’ancien rapprochement utilise la fin du dernier biberon précédent du même jour et enfant", () => {
  const previousDay = bottle(1, "2026-07-10T23:30:00", 99);
  const crossing = { ...bottle(2, "2026-07-11T00:04:00", 50), start: "2026-07-10T23:56:00" };
  const future = bottle(3, "2026-07-11T00:40:00", 45);
  const otherChild = bottle(4, "2026-07-11T00:08:00", 30, 2);
  const nearer = bottle(5, "2026-07-11T00:06:00", 30);
  const waste = [
    { child: 1, time: "2026-07-11T00:20:00", amount: 35 },
    { child: 1, time: "2026-07-11T00:01:00", amount: 20 },
  ];

  assert.deepEqual(balances(applyMilkWasteToFeedings([nearer, previousDay, crossing, future, otherChild], waste)), [
    [5, 0, 30], [1, 99, 0], [2, 45, 5], [3, 45, 0], [4, 30, 0],
  ]);
});

test("une vue partielle ne réattribue pas du lait déjà déduit dans l’historique", () => {
  const earlier = bottle(1, "2026-07-11T08:00:00", 80);
  const later = bottle(2, "2026-07-11T10:00:00", 15);
  const history = [later, earlier];
  const waste = [{ child: 1, time: "2026-07-11T11:00:00", amount: 20 }];

  assert.deepEqual(balances(applyMilkWasteToFeedings(history, waste, { history })), [[2, 0, 15], [1, 75, 5]]);
  assert.deepEqual(balances(applyMilkWasteToFeedings([{ ...earlier }], waste, { history })), [[1, 75, 5]]);
  assert.deepEqual(balances(applyMilkWasteToFeedings([{ ...later }], waste, { history })), [[2, 0, 15]]);
});

test("la valeur visible la plus récente remplace l’ancienne quantité ou l’ancien type", () => {
  const stale = bottle(1, "2026-07-11T08:00:00", 100);
  const fresh = { ...stale, amount: 25 };
  const neighbor = bottle(2, "2026-07-11T07:00:00", 80);
  const history = [stale, neighbor];
  const waste = [{ child: 1, time: "2026-07-11T09:00:00", amount: 45, feeding_id: 1 }];

  const adjusted = applyMilkWasteToFeedings([neighbor, fresh], waste, { history });
  assert.deepEqual(balances(adjusted), [[2, 80, 0], [1, 0, 25]]);
  assert.equal(adjusted[1]._originalAmount, 25);
  const updatedType = { ...fresh, type: "formula" };
  assert.deepEqual(balances(applyMilkWasteToFeedings([updatedType, neighbor], waste, { history })), [
    [1, 25, 0], [2, 80, 0],
  ]);
});

test("à horaire égal, l’ancien ordre détermine encore le biberon déduit en premier", () => {
  const end = "2026-07-11T08:00:00";
  const feedings = [bottle(2, end, 45), bottle(1, end, 60)];
  const waste = [{ child: 1, time: end, amount: 10 }];
  assert.deepEqual(balances(applyMilkWasteToFeedings(feedings, waste)), [[2, 35, 10], [1, 60, 0]]);
});

test("la déduction reste un calcul de consommation, pas une seconde sortie de stock", () => {
  const end = "2026-07-11T09:00:00";
  const breastMilk = Object.freeze(bottle(1, end, 100));
  const formula = Object.freeze({ ...bottle(2, end, 80), type: "formula" });
  const direct = Object.freeze({ ...bottle(3, end, 90), method: "right breast" });
  const feedings = Object.freeze([breastMilk, formula, direct]);
  const waste = [{ child: 1, time: "2026-07-11T09:20:00", amount: 20, feeding_id: 1 }];

  assert.deepEqual(balances(applyMilkWasteToFeedings(feedings, waste)), [[1, 80, 20], [2, 80, 0], [3, null, 0]]);
  assert.equal(calculateCurrentMilkStock([{ amount: 160 }], feedings), 60);
  assert.equal(breastMilk.amount, 100);
});
