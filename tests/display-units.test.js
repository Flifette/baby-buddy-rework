import test from "node:test";
import assert from "node:assert/strict";
import {
  canDisplayFeedingVolume, createDisplayUnits, normalizeDisplayPreferences, parseDisplayPreferences,
} from "../baby-buddy-dashboard/frontend/src/utils/displayUnitPreferences.js";

test("sans unité d’origine confirmée, le dashboard garde son affichage actuel", () => {
  for (const preferences of [{}, { weight: { target: "lb" } }]) {
    const display = createDisplayUnits(preferences, "fr-FR");
    assert.equal(display.unit("weight"), null);
    assert.equal(display.number("weight", 10), null);
    assert.equal(display.format("weight", 10), null);
    assert.equal(display.convert("weight", "10.0236"), "10.0236");
  }
});

test("kg, livres, centimètres, pouces, Celsius et Fahrenheit se convertissent dans les deux sens", () => {
  const fr = createDisplayUnits({
    weight: { source: "kg", target: "lb" },
    length: { source: "cm", target: "in" },
    temperature: { source: "c", target: "f" },
  }, "fr-FR");
  assert.equal(fr.format("weight", 10), "22,05 lb");
  assert.equal(fr.format("length", 65), "25,59 in");
  assert.equal(fr.format("temperature", 37), "98,6 °F");
  assert.equal(fr.convert("temperature", -40), -40);
  const en = createDisplayUnits({
    weight: { source: "lb", target: "kg" },
    length: { source: "in", target: "cm" },
    temperature: { source: "f", target: "c" },
  }, "en-US");
  assert.equal(en.format("weight", 22), "9.98 kg");
  assert.equal(en.format("length", 25), "63.5 cm");
  assert.equal(en.format("temperature", 98.6), "37 °C");
});

test("revenir au mode comme enregistré rend l'unité d’origine sans modifier la mesure", () => {
  const entry = Object.freeze({ weight: 10.01625 });
  const lb = createDisplayUnits({ weight: { source: "kg", target: "lb" } }, "en-US");
  const original = createDisplayUnits({ weight: { source: "kg", target: "" } }, "en-US");
  assert.equal(lb.format("weight", entry.weight), "22.08 lb");
  assert.equal(original.convert("weight", entry.weight), 10.01625);
  assert.equal(original.unit("weight"), "kg");
  assert.equal(original.format("weight", entry.weight), "10.01625 kg");
  assert.deepEqual(entry, { weight: 10.01625 });
});

test("les volumes mL confirmés passent en onces liquides US, pas les volumes non confirmés", () => {
  const options = { volume: { source: "ml", target: "fl-oz" } };
  const display = createDisplayUnits(options, "en-US");
  assert.equal(display.format("volume", 120), "4.06 fl oz");
  assert.equal(display.format("volume", -15), "-0.51 fl oz");
  const unsafe = createDisplayUnits({ volume: { source: "fl-oz", target: "ml" } }, "en-US");
  assert.equal(unsafe.format("volume", 4), null);
  assert.equal(canDisplayFeedingVolume([{ type: "formula", amount: 80 }, { method: "left breast", amount: null }]), true);
  assert.equal(canDisplayFeedingVolume([{ type: "solid food", amount: 20 }, { type: "formula", amount: 80 }]), false);
  assert.equal(canDisplayFeedingVolume([{ amount: 5 }]), false);
});

test("les préférences invalides ou incomplètes et les valeurs manquantes ne fabriquent pas de mesures", () => {
  assert.deepEqual(parseDisplayPreferences("corrupt"), {});
  assert.deepEqual(normalizeDisplayPreferences({
    weight: { source: "lb", target: "f" }, foo: { source: "in", target: "cm" },
    length: { source: "f", target: "cm" },
  }), {
    weight: { source: "lb", target: "" }, length: { source: "", target: "cm" },
  });
  const active = createDisplayUnits({ temperature: { source: "c", target: "f" } }, "en-US");
  for (const value of [null, undefined, "", NaN, true, Infinity, "not a value"]) {
    assert.equal(active.format("temperature", value), "—");
  }
  assert.equal(active.format("temperature", 0), "32 °F");
});
