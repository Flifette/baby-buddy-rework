import { useUnits } from "../utils/units";
import { useLanguage } from "../utils/i18n";
import { chartTooltipItems } from "../utils/formatters";

export default function CustomTooltip({ active, payload, label, labelFormatter, formatValue, showZeroAmount = false }) {
  const units = useUnits();
  const { t } = useLanguage();
  if (!active || !payload?.length) return null;
  const formattedLabel = labelFormatter ? labelFormatter(label) : label;
  const names = { amount: t("chart.amount"), directCount: t("chart.directBreastfeedings"), minutes: t("chart.minutes"), hours: t("chart.hours"), weight: t("chart.weight"), height: t("chart.height") };
  return (
    <div
      style={{
        background: "var(--tooltip-bg)",
        border: "1px solid var(--border)",
        borderRadius: 10,
        padding: "8px 12px",
        fontSize: 12,
        color: "var(--text)",
        backdropFilter: "blur(8px)",
        boxShadow: "0 4px 16px rgba(0,0,0,0.12)",
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{formattedLabel}</div>
      {chartTooltipItems(payload, showZeroAmount).map((p, i) => {
        const dataKey = p.dataKey || p.name;
        const value = dataKey === "hours" ? Number(p.value || 0).toFixed(1) : p.value;
        const displayed = formatValue?.(p.value, dataKey, p.payload);
        return (
        <div
          key={i}
          style={{
            color: p.color,
            display: "flex",
            gap: 8,
            alignItems: "center",
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: p.color,
              display: "inline-block",
            }}
          />
          {names[dataKey] || p.name}: {displayed ?? value}
          {displayed == null && (dataKey === "amount" ? ` ${units.volume}` : dataKey === "minutes" ? " min" : dataKey === "weight" ? ` ${units.weight}` : dataKey === "height" ? ` ${units.length}` : "")}
        </div>
        );
      })}
    </div>
  );
}
