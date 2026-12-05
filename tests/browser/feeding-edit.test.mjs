import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, devices, webkit } from "playwright";
import { startFixture } from "./fixture.mjs";

const engines = [
  { name: "Mobile Chromium", browserType: chromium, device: devices["Pixel 7"], language: "en" },
  { name: "Mobile WebKit", browserType: webkit, device: devices["iPhone 13"], language: "fr" },
];
const testTimeout = (Number(process.env.BABY_BUDDY_TEST_BACKEND_STARTUP_MS) || 30_000) + 60_000;

for (const { name, browserType, device, language } of engines) {
  test(`${name} saves a past bottle in UTC and keeps an edited feeding's exact start`, { timeout: testTimeout }, async (t) => {
    const { state, url } = await startFixture(t);
    const exactStart = "2026-10-07T20:45:13.125Z";
    const privateText = "PRIVATE_FIXTURE_NOTE_DO_NOT_SHOW";
    state.timer = null;
    Object.assign(state.feeding, {
      type: "breast milk", method: "left breast", amount: null,
      start: exactStart, end: "2026-10-07T20:50:30.456Z",
    });
    state.feedingRejection = {
      start: ["Date/time can not be in the future."],
      notes: [privateText],
    };

    const french = language === "fr";
    const browser = await browserType.launch();
    try {
      const context = await browser.newContext({ ...device, locale: french ? "fr-FR" : "en-US", timezoneId: "Europe/Paris" });
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await page.clock.setFixedTime(new Date("2026-10-07T21:00:00Z"));
      await page.addInitScript((lang) => localStorage.setItem("baby-buddy-language", lang), language);
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: "Fixture Child", exact: true }).waitFor();

      await page.locator(".fab-btn").tap();
      await page.locator(".fab-group-items").getByRole("button", { name: french ? "Repas" : "Feedings", exact: true }).tap();
      const add = page.getByRole("dialog", { name: french ? "Ajouter un repas" : "Add a feeding" });
      const dates = add.locator('input[type="datetime-local"]');
      const start = dates.nth(0);
      const end = dates.nth(1);
      await add.locator('input[type="number"]').fill("10");
      await start.fill("2026-10-07T22:00");
      await end.fill("2026-10-07T22:21");
      const save = add.getByRole("button", { name: french ? "Enregistrer le repas" : "Save feeding", exact: true });

      await save.tap();
      const error = add.getByRole("alert").filter({ hasText: french ? /heure de repas dans le futur/ : /feeding time in the future/ });
      await error.waitFor();
      assert.equal(await start.getAttribute("aria-invalid"), "true");
      assert.equal(await end.getAttribute("aria-invalid"), null);
      assert.equal(await start.inputValue(), "2026-10-07T22:00");
      assert.equal(await end.inputValue(), "2026-10-07T22:21");
      assert.deepEqual(state.feedingPosts, [{
        type: "breast milk", method: "bottle", amount: 10, child: 1,
        start: "2026-10-07T20:00:00.000Z", end: "2026-10-07T20:21:00.000Z",
      }]);

      await add.getByText(french ? "Détails techniques" : "Technical details", { exact: true }).tap();
      const createDetails = await add.locator("pre").innerText();
      assert.match(createDetails, french ? /Statut HTTP: 400\nChamps: Début/ : /HTTP status: 400\nFields: Start/);
      assert.match(createDetails, french ? /Opération: Ajouter un repas/ : /Action: Create a feeding/);
      assert.match(createDetails, french ? /\(Début, envoyé\): UTC\+02:00/ : /\(Start, submitted\): UTC\+02:00/);
      assert.doesNotMatch(createDetails, /2026-10-07|22:21|PRIVATE_FIXTURE/);
      assert.equal((await add.textContent()).includes(privateText), false);

      state.feedingRejection = null;
      await start.fill("2026-10-07T22:01");
      assert.equal(await start.getAttribute("aria-invalid"), null);
      await save.tap();
      await add.waitFor({ state: "hidden" });
      assert.deepEqual(state.feedingPosts.at(-1), {
        type: "breast milk", method: "bottle", amount: 10, child: 1,
        start: "2026-10-07T20:01:00.000Z", end: "2026-10-07T20:21:00.000Z",
      });
      assert.equal(state.feedingPosts.length, 2);

      await page.locator(".entry-clickable").getByText(french ? "Sein gauche" : "Left breast", { exact: true }).tap();
      const edit = page.getByRole("dialog", { name: french ? "Modifier le repas" : "Edit feeding", exact: true });
      const editDates = edit.locator('input[type="datetime-local"]');
      assert.equal(await editDates.nth(0).inputValue(), "2026-10-07T22:45");
      const editSave = edit.getByRole("button", { name: french ? "Modifier le repas" : "Edit feeding", exact: true });
      await editDates.nth(1).fill("2026-10-07T22:40");
      await editSave.tap();
      await edit.getByRole("alert").waitFor();
      assert.match(await edit.locator("pre").textContent(), french ? /rien envoyé/ : /not sent/);
      assert.equal(state.feedingPatches.length, 0);

      await editDates.nth(1).fill("2026-10-07T22:55");
      state.feedingPatchRejection = { non_field_errors: ["Date/time can not be in the future."], notes: [privateText] };
      await editSave.tap();
      await edit.getByRole("alert").filter({ hasText: french ? /heure de repas dans le futur/ : /feeding time in the future/ }).waitFor();
      assert.equal(await editDates.nth(0).getAttribute("aria-invalid"), null);
      assert.equal(await editDates.nth(1).getAttribute("aria-invalid"), null);
      const editDetails = await edit.locator("pre").textContent();
      assert.match(editDetails, french ? /Opération: Modifier un repas/ : /Action: Edit a feeding/);
      assert.match(editDetails, french ? /\(Début, inchangé\): UTC\+02:00/ : /\(Start, unchanged\): UTC\+02:00/);
      assert.match(editDetails, french ? /\(Fin, envoyé\): UTC\+02:00/ : /\(End, submitted\): UTC\+02:00/);
      assert.doesNotMatch(editDetails, /2026-10-07|22:55|PRIVATE_FIXTURE/);

      state.feedingPatchRejection = null;
      await editSave.tap();
      await edit.waitFor({ state: "hidden" });
      assert.deepEqual(state.feedingPatches, Array(2).fill({ end: "2026-10-07T20:55:00.000Z" }));
      assert.equal(state.feeding.start, exactStart);

      const otherDevice = await browser.newContext({ ...device, timezoneId: "America/Sao_Paulo" });
      try {
        const otherPage = await otherDevice.newPage();
        await otherPage.clock.setFixedTime(new Date("2026-10-07T21:00:00Z"));
        await otherPage.addInitScript((lang) => localStorage.setItem("baby-buddy-language", lang), language);
        await otherPage.goto(url, { waitUntil: "domcontentloaded" });
        await otherPage.locator(".entry-clickable").getByText(french ? "Sein gauche" : "Left breast", { exact: true }).tap();
        const otherDates = otherPage.getByRole("dialog").locator('input[type="datetime-local"]');
        assert.equal(await otherDates.nth(0).inputValue(), "2026-10-07T17:45");
        assert.equal(await otherDates.nth(1).inputValue(), "2026-10-07T17:55");
      } finally {
        await otherDevice.close();
      }
      assert.deepEqual(pageErrors, []);
    } finally {
      await browser.close();
    }
  });
}
