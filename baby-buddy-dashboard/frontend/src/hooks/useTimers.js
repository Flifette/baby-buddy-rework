import { useMemo, useRef, useState } from "react";
import { api } from "../api";
import { apiErrorTranslationKey } from "../utils/formValidation";

const EMPTY_TIMERS = [];
const childOf = (timer) => timer.child?.id ?? timer.child;

export function useTimers(serverTimers = EMPTY_TIMERS, childId, refresh, confirmTimer) {
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState(null);
  const inFlight = useRef(false);

  const activeTimers = useMemo(() => {
    if (childId == null) return EMPTY_TIMERS;
    return serverTimers
      .filter((timer) => childOf(timer) == null || String(childOf(timer)) === String(childId))
      .map((timer) => ({ ...timer, name: timer.name || "timer", start: new Date(timer.start) }))
      .filter((timer) => !Number.isNaN(timer.start.getTime()));
  }, [serverTimers, childId]);

  const run = async (mutation, timerId) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setErrorKey(null);
    try {
      await mutation();
    } catch (error) {
      if (timerId != null && error?.status === 404 && !error.uncertain) {
        confirmTimer(timerId, null);
        setErrorKey("form.error.timerStopped");
        return;
      }
      const key = apiErrorTranslationKey(error);
      setErrorKey(key === "form.error.unconfirmed" ? "timer.unconfirmed" : key);
    } finally {
      inFlight.current = false;
      setBusy(false);
      void refresh();
    }
  };

  return {
    activeTimers, busy, errorKey,
    startTimer: (name) => childId != null && run(async () => {
      const saved = await api.createTimer({ child: childId, name });
      confirmTimer(saved.id, { ...saved, child: saved.child ?? childId, name: saved.name || name });
    }),
    editTimer: (timer, start) => run(async () => {
      const saved = await api.updateTimer(timer.id, { start });
      confirmTimer(timer.id, { ...timer, ...saved, start: saved?.start || start });
    }, timer.id),
    discardTimer: (id) => run(async () => {
      await api.deleteTimer(id);
      confirmTimer(id, null);
    }, id),
    confirmTimerSaved: (id) => confirmTimer(id, null),
  };
}
