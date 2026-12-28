import test from "node:test";
import assert from "node:assert/strict";
import { getAge } from "../baby-buddy-dashboard/frontend/src/utils/formatters.js";

test("l'âge suit les dates du calendrier local, même autour des changements d'heure", () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = "Europe/Paris";
    assert.equal(getAge("2026-03-28", "fr", new Date(2026, 2, 30, 0, 1)), "2 jours");
    process.env.TZ = "America/New_York";
    assert.equal(getAge("2026-04-15", "en", new Date(2026, 4, 14, 23)), "29 days");
    assert.equal(getAge("2026-10-31", "en", new Date(2026, 10, 1, 23, 30)), "1 day");
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test("les mois courts et les anniversaires de fin de mois utilisent le dernier jour disponible", () => {
  assert.equal(getAge("2026-01-20", "fr", new Date(2026, 2, 5)), "1 mois 13 j");
  assert.equal(getAge("2026-01-31", "en", new Date(2026, 1, 28)), "1 month 0 d");
  assert.equal(getAge("2026-01-31", "fr", new Date(2026, 2, 1)), "1 mois 1 j");
  assert.equal(getAge("2024-02-29", "fr", new Date(2025, 1, 28)), "1 an");
  assert.equal(getAge("2024-12-30", "en", new Date(2026, 0, 30)), "1 year 1 month");
});

test("une date invalide ou future ne produit jamais un âge négatif ou NaN", () => {
  const now = new Date(2026, 1, 28);
  assert.equal(getAge("2026-02-29", "fr", now), "—");
  assert.equal(getAge(null, "en", now), "—");
  assert.equal(getAge("2026-03-01", "en", now), "0 days");
  assert.equal(getAge("2026-02-28", "fr", now), "0 jour");
});
