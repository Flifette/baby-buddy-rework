import assert from "node:assert/strict";
import test from "node:test";
import { chromium, webkit, devices } from "playwright";
import { startFixture } from "./fixture.mjs";

test("A Home Assistant 401 keeps the bottle draft and only retries a read until the user saves", {
  timeout: (Number(process.env.BABY_BUDDY_TEST_BACKEND_STARTUP_MS) || 30_000) + 60_000,
}, async (t) => {
  const { state, url } = await startFixture(t);
  state.timer = null;
  const browser = await webkit.launch();
  try {
    const page = await browser.newPage({ ...devices["iPhone 13"], timezoneId: "Europe/Paris", locale: "fr-FR" });
    page.setDefaultTimeout(15_000);
    await page.clock.setFixedTime(new Date("2026-12-27T20:19:00Z"));
    await page.addInitScript(() => localStorage.setItem("baby-buddy-language", "fr"));
    let expired = false;
    let posts = 0;
    let deniedReads = 0;
    await page.route("**/api/hassio_ingress/*/api/**", (route) => {
      if (route.request().method() === "POST") posts++;
      else if (expired) deniedReads++;
      return expired
        ? route.fulfill({ status: 401, contentType: "text/plain", body: "401: Unauthorized" })
        : route.continue();
    });
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Fixture Child" }).waitFor();
    await page.locator(".fab-btn").tap();
    await page.locator(".fab-group-items").getByRole("button", { name: "Repas", exact: true }).tap();
    const form = page.getByRole("dialog", { name: "Ajouter un repas" });
    await form.locator("select").first().selectOption("formula");
    const amount = form.locator('input[type="number"]');
    const dates = form.locator('input[type="datetime-local"]');
    await amount.fill("160");
    await dates.first().fill("2026-12-27T21:03");
    await dates.last().fill("2026-12-27T21:18");
    await form.locator('input[type="text"]').fill("PRIVATE_DRAFT");
    const save = form.getByRole("button", { name: "Enregistrer le repas" });
    expired = true;
    await save.tap();
    const alert = form.getByRole("alert");
    await alert.waitFor();
    assert.match(await alert.innerText(), /session Home Assistant/i);
    assert.doesNotMatch(await alert.innerText(), /jeton|API/);
    await form.getByText("Détails techniques", { exact: true }).tap();
    const details = await form.locator("pre").innerText();
    assert.match(details, /ingressSession/);
    assert.doesNotMatch(details, /PRIVATE_DRAFT|160|2026-12-27|Unauthorized/);
    const check = form.getByRole("button", { name: "Vérifier la connexion" });
    await check.tap();
    await check.waitFor();
    assert.ok(deniedReads > 0);
    assert.equal(posts, 1);
    assert.equal(state.feedingPosts.length, 0);
    expired = false;
    await check.tap();
    await form.getByText(/Connexion rétablie/).waitFor();
    assert.equal(await amount.inputValue(), "160");
    assert.equal(await dates.first().inputValue(), "2026-12-27T21:03");
    assert.equal(await dates.last().inputValue(), "2026-12-27T21:18");
    assert.equal(await form.locator('input[type="text"]').inputValue(), "PRIVATE_DRAFT");
    assert.equal(posts, 1);
    await save.tap();
    await form.waitFor({ state: "hidden" });
    assert.equal(posts, 2);
    assert.deepEqual(state.feedingPosts, [{
      type: "formula", method: "bottle", amount: 160, child: 1, notes: "PRIVATE_DRAFT",
      start: "2026-12-27T20:03:00.000Z", end: "2026-12-27T20:18:00.000Z",
    }]);
  } finally {
    await browser.close();
  }
});

test("A denied refresh stops after the first read, keeps the displayed child and recovers", {
  timeout: (Number(process.env.BABY_BUDDY_TEST_BACKEND_STARTUP_MS) || 30_000) + 60_000,
}, async (t) => {
  const { state, url } = await startFixture(t);
  state.timer = null;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ ...devices["Pixel 7"], locale: "en-US" });
    page.setDefaultTimeout(15_000);
    await page.addInitScript(() => localStorage.setItem("baby-buddy-language", "en"));
    await page.goto(url, { waitUntil: "domcontentloaded" });
    const child = page.getByRole("heading", { name: "Fixture Child" });
    await child.waitFor();
    const refresh = page.locator('.app-header button[aria-busy="false"]');
    await refresh.waitFor();
    const denied = [];
    const pattern = "**/api/hassio_ingress/*/api/**";
    await page.route(pattern, (route) => {
      denied.push(route.request().method() + " " + new URL(route.request().url()).pathname.split("/").at(-2));
      return route.fulfill({ status: 401, body: "401: Unauthorized" });
    });
    await refresh.click();
    const notice = page.locator(".sync-notice").filter({ hasText: /Home Assistant session/ });
    await notice.waitFor();
    assert.deepEqual(denied, ["GET children"]);
    assert.equal(await child.isVisible(), true);
    await page.unroute(pattern);
    await notice.getByRole("button").click();
    await notice.waitFor({ state: "hidden" });
    assert.equal(await child.isVisible(), true);
    assert.equal(state.feedingPosts.length, 0);
  } finally {
    await browser.close();
  }
});
