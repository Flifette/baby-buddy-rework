import { localDateKey, localDayWindow } from "./formatters.js";

export const currentDayKey = () => localDateKey(new Date());

// Local days need not last 24 hours. A sleeping tablet can also miss midnight.
export function subscribeToLocalDay(notify) {
  let timeout;
  function schedule() {
    const now = new Date();
    const { end } = localDayWindow(localDateKey(now));
    timeout = window.setTimeout(sync, end - now.getTime());
  }
  function sync() {
    window.clearTimeout(timeout);
    schedule();
    notify();
  }

  schedule();
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pageshow", sync);
  window.addEventListener("focus", sync);
  return () => {
    window.clearTimeout(timeout);
    document.removeEventListener("visibilitychange", sync);
    window.removeEventListener("pageshow", sync);
    window.removeEventListener("focus", sync);
  };
}
