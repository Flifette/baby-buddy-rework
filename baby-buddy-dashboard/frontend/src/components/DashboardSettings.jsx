import { useId, useRef, useState } from "react";
import { useLanguage } from "../utils/i18n";
import DisplayUnitSettings from "./DisplayUnitSettings";
import Modal from "./Modal";

const TABS = [
  {
    id: "overview",
    label: "nav.overview",
    tiles: ["feedingSummary", "sleepSummary", "diaperSummary", "pumpingSummary", "feedings", "sleep", "diapers", "pumping", "tummy"],
  },
  {
    id: "growth",
    label: "nav.growth",
    tiles: ["measurements", "feedingSummary", "milkWasteSummary", "sleepSummary", "tummySummary", "feedingChart", "sleepChart", "tummyChart", "weightChart", "heightChart", "milkStock"],
  },
  { id: "units", label: "settings.units.title" },
];

export default function DashboardSettings({ onClose, tileVisibility, setTileVisibility, displayUnits }) {
  const { t } = useLanguage();
  const id = useId();
  const tabRefs = useRef([]);
  const [selected, setSelected] = useState(0);

  function moveTab(event, index) {
    let next;
    if (event.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    else return;
    event.preventDefault();
    setSelected(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <Modal title={t("settings.title")} onClose={onClose}>
      <div className="settings-tabs" role="tablist" aria-label={t("settings.title")}>
        {TABS.map((tab, index) => (
          <button
            type="button"
            role="tab"
            key={tab.id}
            id={`${id}-${tab.id}-tab`}
            aria-controls={`${id}-${tab.id}-panel`}
            aria-selected={selected === index}
            tabIndex={selected === index ? 0 : -1}
            ref={(button) => { tabRefs.current[index] = button; }}
            onClick={() => setSelected(index)}
            onKeyDown={(event) => moveTab(event, index)}
          >
            {t(tab.label)}
          </button>
        ))}
      </div>
      {TABS.map((tab, index) => (
        <div
          key={tab.id}
          id={`${id}-${tab.id}-panel`}
          role="tabpanel"
          aria-labelledby={`${id}-${tab.id}-tab`}
          hidden={selected !== index}
        >
          {selected === index && (tab.tiles ? tab.tiles.map((key) => (
            <label key={key} className="tile-setting-row">
              <input
                type="checkbox"
                checked={tileVisibility[tab.id][key] !== false}
                onChange={(event) => {
                  const { checked } = event.target;
                  setTileVisibility((previous) => ({
                    ...previous,
                    [tab.id]: { ...previous[tab.id], [key]: checked },
                  }));
                }}
              />
              <span>{t(`settings.${tab.id}.${key}`)}</span>
            </label>
          )) : <DisplayUnitSettings preferences={displayUnits.preferences} onChange={displayUnits.change} />)}
        </div>
      ))}
    </Modal>
  );
}
