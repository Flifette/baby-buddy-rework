import assert from "node:assert/strict";
import test from "node:test";
import { webkit } from "playwright";
import { startFixture } from "./fixture.mjs";

test("Day follows today on tablet wake without losing a historical selection or a timer draft", {
  timeout: (Number(process.env.BABY_BUDDY_TEST_BACKEND_STARTUP_MS) || 30_000) + 60_000,
}, async (t) => {
  const { state, url } = await startFixture(t);
  state.timer.start = "2026-10-08T21:40:00Z";
  const browser = await webkit.launch();
  try {
    const page = await browser.newPage({ hasTouch: true, timezoneId: "Europe/Paris" });
    page.setDefaultTimeout(10_000);
    await page.clock.setFixedTime(new Date("2026-10-07T21:59:00Z"));
    await page.addInitScript(() => localStorage.setItem("baby-buddy-language", "en"));
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.locator(".tab-nav").getByRole("button", { name: "Day", exact: true }).tap();
    const calendar = page.locator(".day-date-picker input");
    const expectDay = (value, max) => page.waitForFunction(([value, max]) => {
      const input = document.querySelector(".day-date-picker input");
      return input?.value === value && input.max === max;
    }, [value, max]);
    await expectDay("2026-10-07", "2026-10-07");
    await calendar.fill("2026-10-05");
    await expectDay("2026-10-05", "2026-10-07");

    await page.clock.setFixedTime(new Date("2026-10-08T21:59:00Z"));
    await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
    await expectDay("2026-10-05", "2026-10-08");
    await page.locator(".day-today").tap();
    await expectDay("2026-10-08", "2026-10-08");

    await page.locator(".timer-bar .timer-save-btn").tap();
    const note = page.getByRole("dialog").getByPlaceholder("Optional", { exact: true });
    await note.fill("Keep this draft");
    await page.clock.setFixedTime(new Date("2026-10-08T22:01:00Z"));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expectDay("2026-10-09", "2026-10-09");
    assert.equal(await note.inputValue(), "Keep this draft");
    assert.deepEqual(state.sleepPosts, []);
  } finally {
    await browser.close();
  }
});
