import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, devices, webkit } from "playwright";
import { startFixture } from "./fixture.mjs";

const engines = [
  { name: "Mobile Chromium", browserType: chromium, device: devices["Pixel 7"], language: "en" },
  { name: "Mobile WebKit", browserType: webkit, device: devices["iPhone 13"], language: "fr" },
];
const timeout = (Number(process.env.BABY_BUDDY_TEST_BACKEND_STARTUP_MS) || 30_000) + 60_000;

// Returning online refreshes the data without moving focus out of the datetime input.
async function readTimers(page, trigger = () => page.evaluate(() => window.dispatchEvent(new Event("online")))) {
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === "GET" && new URL(r.url()).pathname.endsWith("/timers/")),
    trigger(),
  ]);
  assert.equal(response.status(), 200);
  await page.locator('button.refresh-btn[aria-busy="false"]').waitFor({ state: "attached" });
  return (await response.json()).results;
}

for (const { name, browserType, device, language } of engines) {
  test(`${name} distinguishes a timer refresh from a concurrent edit and drops a stopped timer after PATCH`, { timeout }, async (t) => {
    const { state, url } = await startFixture(t);
    const browser = await browserType.launch();
    try {
      const page = await browser.newPage({ ...device, timezoneId: "UTC" });
      page.setDefaultTimeout(10_000);
      await page.addInitScript((lang) => localStorage.setItem("baby-buddy-language", lang), language);
      await page.goto(url, { waitUntil: "domcontentloaded" });
      const timer = page.locator(".timer-bar");
      const input = timer.locator(".timer-edit-input");
      const changed = page.getByRole("alert").filter({
        hasText: language === "fr" ? /minuteur a été modifié ailleurs/i : /timer was edited elsewhere/i,
      });
      const draft = new Date(Date.now() - 1_200_000).toISOString().slice(0, 16);
      const edit = async () => {
        await timer.locator(".timer-elapsed").tap();
        await input.evaluate((e, value) => {
          e.focus();
          e.value = value;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        }, draft);
      };

      // Another device really changed the start time while the editor was open.
      await edit();
      state.timer.start = new Date(Date.now() - 900_000).toISOString();
      await readTimers(page);
      await input.blur();
      await changed.waitFor();
      assert.deepEqual(state.timerPatches, []);

      // A fresh object with the same instant is not another edit.
      await edit();
      await readTimers(page);
      assert.equal(await input.inputValue(), draft);
      state.stopOnTimerPatch = true;
      const firstRead = await readTimers(page, () => input.blur());
      assert.deepEqual(state.timerPatches, [{ start: `${draft}:00.000Z` }]);
      assert.equal(await changed.count(), 0);
      assert.deepEqual(firstRead, []);
      assert.deepEqual(await readTimers(page), []);
      await timer.waitFor({ state: "detached" });
    } finally {
      await browser.close();
    }
  });

  test(`${name} falls back from a broken avatar and keeps a note when another device stops the timer`, { timeout }, async (t) => {
    const { state, url } = await startFixture(t);
    state.child.picture = new URL("/media/missing.jpg", url).href;
    const browser = await browserType.launch();
    try {
      const french = language === "fr";
      const page = await browser.newPage({ ...device });
      page.setDefaultTimeout(10_000);
      await page.addInitScript((lang) => localStorage.setItem("baby-buddy-language", lang), language);
      await page.route("**/api/media/**", route => route.fulfill({ status: 404 }));
      await Promise.all([
        page.waitForResponse(r => r.url().endsWith("/missing.jpg") && r.status() === 404),
        page.goto(url, { waitUntil: "domcontentloaded" }),
      ]);
      await page.locator(".avatar svg").waitFor();
      assert.equal(await page.locator(".avatar img").count(), 0);

      await page.locator(".timer-bar .timer-save-btn").tap();
      const dialog = page.getByRole("dialog");
      const note = dialog.getByPlaceholder(french ? "Facultative" : "Optional", { exact: true });
      const save = dialog.getByRole("button", { name: french ? "Enregistrer le sommeil" : "Save sleep", exact: true });
      await note.fill("Keep this draft");
      assert.equal(await save.isEnabled(), true);
      state.timer = null;
      await readTimers(page);
      await dialog.getByRole("alert").filter({
        hasText: french ? /minuteur a déjà été arrêté/i : /timer has already stopped/i,
      }).waitFor();
      assert.equal(await save.isDisabled(), true);
      assert.equal(await note.inputValue(), "Keep this draft");
      assert.deepEqual(state.sleepPosts, []);
    } finally {
      await browser.close();
    }
  });

  test(`${name} keeps its data and can save a timer after a temporary failure`, { timeout }, async (t) => {
    const { state, url } = await startFixture(t);
    const browser = await browserType.launch();
    try {
      const french = language === "fr";
      const context = await browser.newContext({ ...device, locale: french ? "fr-FR" : "en-US" });
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await page.addInitScript((lang) => localStorage.setItem("baby-buddy-language", lang), language);
      await page.goto(url, { waitUntil: "domcontentloaded" });

      const child = page.getByRole("heading", { name: "Fixture Child", exact: true });
      const timer = page.locator(".timer-bar");
      const refresh = page.getByRole("button", { name: french ? "Actualiser" : "Refresh", exact: true });
      const syncError = page.getByRole("status").and(page.locator(".sync-error"));
      const feeding = page.getByText("37 mL", { exact: true });
      await child.waitFor();
      await timer.waitFor();
      await feeding.waitFor();
      assert.equal(await page.evaluate(() => document.baseURI), url);

      state.sleepReadUnavailable = true;
      await refresh.tap();
      await syncError.waitFor();
      assert.equal(await child.isVisible(), true);
      assert.equal(await timer.isVisible(), true);
      assert.equal(await feeding.isVisible(), true);
      state.sleepReadUnavailable = false;
      await refresh.tap();
      await syncError.waitFor({ state: "hidden" });

      await context.setOffline(true);
      await refresh.tap();
      await syncError.waitFor();
      assert.equal(await timer.isVisible(), true);
      assert.equal(await feeding.isVisible(), true);
      state.feeding.amount = 53;
      let markPending;
      let releaseRead;
      const readPending = new Promise((resolve) => { markPending = resolve; });
      const readGate = new Promise((resolve) => { releaseRead = resolve; });
      await page.route("**/api/baby-buddy/pumping/**", async (route) => {
        markPending();
        await readGate;
        await route.continue();
      }, { times: 1 });
      await context.setOffline(false);
      await syncError.waitFor({ state: "hidden" });
      await page.getByText("53 mL", { exact: true }).waitFor();
      await readPending;

      // Simulate leaving and restoring the WebView without reloading it.
      await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      state.feeding.amount = 61;
      assert.equal(await page.getByText("53 mL", { exact: true }).isVisible(), true);
      await page.evaluate(() => {
        delete document.visibilityState;
        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      });
      releaseRead();
      await page.getByText("61 mL", { exact: true }).waitFor();

      const save = page.getByRole("button", { name: french ? "Enregistrer le sommeil" : "Save sleep", exact: true });
      const note = page.getByPlaceholder(french ? "Facultative" : "Optional", { exact: true });
      const formError = page.getByRole("alert").filter({
        hasText: french ? /avant de réessayer/i : /before trying again/i,
      });
      await timer.locator(".timer-save-btn").tap();
      await page.getByRole("dialog").getByRole("button", { name: french ? "Fermer" : "Close", exact: true }).tap();
      await save.waitFor({ state: "hidden" });
      assert.equal(await timer.isVisible(), true);
      assert.deepEqual(state.sleepPosts, []);

      state.sleepWriteUnavailable = true;
      await timer.locator(".timer-save-btn").tap();
      await note.fill("Browser fixture note");
      await save.tap();
      await formError.waitFor();
      assert.equal(await note.inputValue(), "Browser fixture note");
      assert.deepEqual(state.sleepPosts, [{ child: 1, timer: 12, notes: "Browser fixture note" }]);
      const details = page.getByRole("dialog").locator(".form-diagnostics");
      await details.locator("summary").tap();
      const report = await details.locator("pre").textContent();
      assert.match(report, french ? /Version du dashboard: \d+\.\d+\.\d+/ : /Dashboard version: \d+\.\d+\.\d+/);
      assert.match(report, french ? /Statut HTTP: 504/ : /HTTP status: 504/);
      assert.doesNotMatch(report, /Browser fixture note|Fixture Child|Fixture write unavailable/);

      state.sleepWriteUnavailable = false;
      await save.tap();
      await save.waitFor({ state: "hidden" });
      await timer.waitFor({ state: "hidden" });
      assert.equal(state.sleepPosts.length, 2, "Only two explicit taps submitted a sleep entry");
      assert.equal(state.timer, null);
      assert.deepEqual(pageErrors, []);
    } finally {
      await browser.close();
    }
  });
}
