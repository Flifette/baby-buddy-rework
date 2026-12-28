import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, devices } from "playwright";
import { startFixture } from "./fixture.mjs";

const timeout = (Number(process.env.BABY_BUDDY_TEST_BACKEND_STARTUP_MS) || 30_000) + 60_000;

test("Mobile Chromium links a leftover to yesterday's bottle through the real local API", { timeout }, async (t) => {
  const { state, url } = await startFixture(t);
  state.timer = null;
  Object.assign(state.feeding, {
    type: "breast milk", method: "bottle", amount: 100,
    start: "2026-10-07T23:54:00Z", end: "2026-10-07T23:59:00Z",
  });
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ ...devices["Pixel 7"], timezoneId: "UTC", locale: "en-US" });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    await page.clock.setFixedTime(new Date("2026-10-08T00:20:00Z"));
    await page.addInitScript(() => localStorage.setItem("baby-buddy-language", "en"));
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.locator(".entry-clickable").getByText("100 mL Bottle", { exact: true }).waitFor();

    await page.locator(".fab-btn").tap();
    await page.locator(".fab-group-items").getByRole("button", { name: "Uneaten milk", exact: true }).tap();
    const form = page.getByRole("dialog", { name: "Record uneaten milk" });
    await form.locator('input[type="number"]').fill("20");
    await form.locator('input[type="datetime-local"]').fill("2026-10-08T00:01");
    const bottles = form.getByRole("combobox", { name: "Breast milk bottle (optional)" });
    const bottle = bottles.locator(`option[value="${state.feeding.id}"]`);
    await bottle.waitFor({ state: "attached" });
    assert.match(await bottle.textContent(), /Oct 7, 2026.*100 mL/);
    assert.equal(await bottles.inputValue(), "", "The form must not guess a bottle");
    await bottles.selectOption(String(state.feeding.id));

    await form.locator('input[type="number"]').fill("101");
    await form.getByRole("button", { name: "Save uneaten milk", exact: true }).tap();
    await form.getByText(/total uneaten milk exceeds/).waitFor();
    assert.equal(await form.locator('input[type="number"]').getAttribute("aria-invalid"), "true");
    await form.locator('input[type="number"]').fill("20");

    const saving = page.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith("/api/milk-waste") && response.request().method() === "POST");
    await form.getByRole("button", { name: "Save uneaten milk", exact: true }).tap();
    const saved = await saving;
    assert.equal(saved.ok(), true);
    assert.equal((await saved.json()).feeding_id, state.feeding.id);
    await form.waitFor({ state: "hidden" });
    await page.locator(".entry-clickable").getByText("80 mL Bottle · 20 mL uneaten", { exact: true }).waitFor();
    assert.equal(state.feeding.amount, 100, "The original bottle and stock input must not be changed");
  } finally {
    await browser.close();
  }
});
