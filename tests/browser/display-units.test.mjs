import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, devices, webkit } from "playwright";
import { startFixture } from "./fixture.mjs";

const timeout = (Number(process.env.BABY_BUDDY_TEST_BACKEND_STARTUP_MS) || 30_000) + 60_000;
const cases = [
  {
    name: "Mobile Chromium", engine: chromium, device: devices["Pixel 7"], language: "en", locale: "en-US",
    settings: "Settings", section: "Display units", close: "Close", overview: "Overview", growth: "Growth", day: "Day",
    overviewTile: "Recent feedings", growthTile: "Recent measurements",
    weight: "Weight", temperature: "Temperature", volume: "Milk volume", target: "display unit", source: "recorded unit",
    original: "Not specified", convertedWeight: "22.05 lb", convertedTemp: "98.6 °F", convertedVolume: "4.06 fl oz", editWeight: "Edit weight",
  },
  {
    name: "Mobile WebKit", engine: webkit, device: devices["iPhone 13"], language: "fr", locale: "fr-FR",
    settings: "Réglages", section: "Unités d’affichage", close: "Fermer", overview: "Aperçu", growth: "Croissance", day: "Journée",
    overviewTile: "Repas récents", growthTile: "Mesures récentes",
    weight: "Poids", temperature: "Température", volume: "Volume de lait", target: "unité d’affichage", source: "unité des relevés",
    original: "Non renseignée", convertedWeight: "22,05 lb", convertedTemp: "98,6 °F", convertedVolume: "4,06 fl oz", editWeight: "Modifier le poids",
  },
];

for (const labels of cases) {
  test(`${labels.name} keeps display units separate from editing and storage`, { timeout }, async (t) => {
    const { state, url } = await startFixture(t);
    state.timer = null;
    state.weights = [
      { id: 21, child: 1, weight: 10, date: "2026-10-08" },
      { id: 23, child: 1, weight: 9.8, date: "2026-10-06" },
    ];
    state.temperatures = [{ id: 22, child: 1, temperature: 37, time: "2026-10-08T06:00:00Z" }];
    Object.assign(state.feeding, { amount: 120, start: "2026-10-08T07:00:00Z", end: "2026-10-08T07:10:00Z" });
    const browser = await labels.engine.launch();
    try {
      const context = await browser.newContext({ ...labels.device, timezoneId: "UTC", locale: labels.locale });
      const page = await context.newPage();
      page.setDefaultTimeout(12_000);
      const writes = [];
      page.on("request", (request) => {
        if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) writes.push(request.method());
      });
      await page.clock.setFixedTime(new Date("2026-10-08T18:00:00Z"));
      await page.addInitScript((language) => localStorage.setItem("baby-buddy-language", language), labels.language);
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: "Fixture Child", exact: true }).waitFor();
      const tab = (name) => page.locator(".tab-nav").getByRole("button", { name, exact: true });
      const growthWeight = (text) => page.getByText(text, { exact: true }).and(page.locator("div"));
      const showSettings = () => page.getByRole("button", { name: labels.settings, exact: true }).tap();
      const modal = page.getByRole("dialog", { name: labels.settings });
      const settingsTabs = modal.getByRole("tablist");
      const settingsTab = (name, selected) => settingsTabs.getByRole("tab", { name, exact: true, selected });
      const settingsPanel = (name) => modal.getByRole("tabpanel", { name, exact: true });
      const choose = (measure, label) => settingsPanel(labels.section).getByRole("combobox", { name: `${measure} — ${label}`, exact: true });
      const weightTarget = choose(labels.weight, labels.target);
      const weightSource = choose(labels.weight, labels.source);
      const showDisplayUnits = async () => {
        await showSettings();
        await settingsTab(labels.overview, true).waitFor();
        await settingsTab(labels.section).tap();
        await weightTarget.waitFor();
      };
      const closeSettings = () => modal.getByRole("button", { name: labels.close, exact: true }).tap();
      await tab(labels.growth).tap();
      await growthWeight("10 kg").waitFor();
      await showSettings();
      await settingsTab(labels.overview, true).waitFor();
      assert.equal(await settingsTabs.getByRole("tab").count(), 3);
      await settingsPanel(labels.overview).getByRole("checkbox", { name: labels.overviewTile, exact: true }).waitFor();

      await settingsTab(labels.growth).tap();
      await settingsTab(labels.growth, true).waitFor();
      await settingsPanel(labels.growth).getByRole("checkbox", { name: labels.growthTile, exact: true }).waitFor();
      assert.equal(await modal.getByRole("combobox").count(), 0);

      await settingsTab(labels.growth).press("ArrowRight");
      await settingsTab(labels.section, true).waitFor();
      assert.equal(await weightTarget.inputValue(), "");
      assert.equal(await weightSource.count(), 0);
      await weightTarget.selectOption("lb");
      assert.equal(await weightSource.inputValue(), "");
      await weightSource.getByRole("option", { name: labels.original }).waitFor({ state: "attached" });
      await closeSettings();
      await growthWeight("10 kg").waitFor();
      await showDisplayUnits();
      assert.equal(await weightTarget.inputValue(), "lb");
      await weightSource.selectOption("kg");
      await choose(labels.temperature, labels.target).selectOption("f");
      await choose(labels.temperature, labels.source).selectOption("c");
      await choose(labels.volume, labels.target).selectOption("fl-oz");
      await choose(labels.volume, labels.source).selectOption("ml");
      await closeSettings();
      await growthWeight(labels.convertedWeight).waitFor();
      await page.locator(".recharts-yAxis .recharts-cartesian-axis-tick-value").filter({ hasText: /lb$/ }).first().waitFor();
      await tab(labels.overview).tap();
      await page.locator(".entry-clickable").filter({ hasText: labels.convertedVolume }).first().waitFor();

      await page.reload({ waitUntil: "domcontentloaded" });
      await tab(labels.growth).tap();
      await growthWeight(labels.convertedWeight).waitFor();
      await tab(labels.day).tap();
      await page.getByText(labels.convertedTemp, { exact: true }).waitFor();
      await page.getByText(labels.convertedWeight, { exact: true }).tap();
      const editor = page.getByRole("dialog", { name: labels.editWeight });
      await editor.getByText(`${labels.weight} (kg)`, { exact: true }).waitFor();
      assert.equal(Number(await editor.locator('input[type="number"]').inputValue()), 10);
      await editor.getByRole("button", { name: labels.close, exact: true }).tap();

      await showDisplayUnits();
      assert.equal(await weightTarget.inputValue(), "lb");
      await weightTarget.selectOption("");
      await closeSettings();
      await page.getByText("10 kg", { exact: true }).waitFor();
      assert.equal(state.weights[0].weight, 10);
      assert.equal(state.temperatures[0].temperature, 37);
      assert.equal(state.feeding.amount, 120);
      assert.deepEqual(writes, []);
    } finally {
      await browser.close();
    }
  });
}
