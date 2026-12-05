import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { startFixture } from "./fixture.mjs";

test("a missing stock is not zero, narrow charts fit and dialogs work from the keyboard", {
  timeout: (Number(process.env.BABY_BUDDY_TEST_BACKEND_STARTUP_MS) || 30_000) + 60_000,
}, async (t) => {
  const { state, url } = await startFixture(t);
  state.stockPumpingUnavailable = true;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 900 }, locale: "en-US" });
    await page.route(/https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.abort());
    await page.addInitScript(() => localStorage.setItem("baby-buddy-language", "en"));
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Fixture Child" }).waitFor();
    const navigation = page.locator(".tab-nav");
    await navigation.getByRole("button", { name: "Growth", exact: true }).click();
    const stock = page.locator(".stock-current");
    await stock.getByText("Data unavailable", { exact: true }).waitFor();
    assert.equal(await stock.locator("strong").textContent(), "—");

    state.stockPumpingUnavailable = false;
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await stock.getByText("0 mL", { exact: true }).waitFor();

    state.stockPumpingUnavailable = true;
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await stock.getByText(/Last known value/).waitFor();
    await navigation.getByRole("button", { name: "Overview", exact: true }).click();
    await page.getByText(/Last known value/).waitFor();
    state.stockPumpingUnavailable = false;

    for (const tab of ["Growth", "Overview"]) {
      await navigation.getByRole("button", { name: tab, exact: true }).click();
      const grids = await page.locator(".tab-content").evaluate(root => {
        return [...root.querySelectorAll("div")].filter(div => div.style.gridTemplateColumns.includes("320px"))
          .map(div => [...div.children].every(card => card.getBoundingClientRect().right <= document.documentElement.clientWidth));
      });
      assert.ok(grids.length > 0 && grids.every(Boolean), `${tab} cards fit at 320px`);
    }

    const settings = page.getByRole("button", { name: "Settings", exact: true });
    await settings.focus();
    await page.keyboard.press("Enter");
    const modal = page.getByRole("dialog", { name: "Settings" });
    await modal.waitFor();
    for (const key of ["Tab", "Shift+Tab", "Shift+Tab"]) {
      await page.keyboard.press(key);
      assert.ok(await modal.evaluate(dialog => dialog.contains(document.activeElement)));
    }
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden" });
    assert.ok(await settings.evaluate(button => button === document.activeElement));

    const discard = page.locator(".timer-discard-btn");
    await discard.click();
    const confirm = page.getByRole("dialog");
    await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal(state.timer.id, 12, "Closing confirmation must keep the timer");
    assert.equal(await discard.isVisible(), true);
  } finally {
    await browser.close();
  }
});
