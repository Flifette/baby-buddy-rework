import assert from "node:assert/strict";
import test from "node:test";
import { currentDayKey, subscribeToLocalDay } from "../baby-buddy-dashboard/frontend/src/utils/localDayClock.js";

test("l’horloge suit chaque minuit local, même sur des journées de 23 h ou 25 h", (t) => {
  const originalZone = process.env.TZ;
  t.after(() => {
    if (originalZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalZone;
    delete globalThis.window;
    delete globalThis.document;
  });
  process.env.TZ = "Europe/Paris";
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.parse("2026-03-28T22:59:59Z") });
  globalThis.window = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
  globalThis.document = new EventTarget();
  const seen = [];
  const stop = subscribeToLocalDay(() => seen.push(currentDayKey()));
  const hour = 3_600_000;

  t.mock.timers.tick(1000);
  t.mock.timers.tick(23 * hour);
  assert.deepEqual(seen, ["2026-03-29", "2026-03-30"]);

  // La tablette peut rester en veille bien après le réveil programmé.
  t.mock.timers.setTime(Date.parse("2026-10-24T22:00:00Z"));
  window.dispatchEvent(new Event("pageshow"));
  t.mock.timers.tick(24 * hour);
  assert.deepEqual(seen, ["2026-03-29", "2026-03-30", "2026-10-25"]);
  t.mock.timers.tick(hour);
  assert.equal(seen.at(-1), "2026-10-26");
  stop();
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("focus"));
  t.mock.timers.tick(24 * hour);
  assert.equal(seen.length, 4);
});
