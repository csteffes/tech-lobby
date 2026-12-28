import { CompanyLogo } from "@/components/company-logo";
import { formatMoney, formatRankedMoney } from "@/lib/format";
import type { TrendCompany } from "@/lib/trend-explorer";
import { billChange, signedChange, splitTiles, trendTone, type TrendMetric } from "@/lib/trend-map";

const labels: Record<string, string> = {
  "meta-platforms": "Meta",
  "sk-americas-sk-hynix": "SK hynix",
  "cisco-systems": "Cisco",
  "samsung-electronics": "Samsung",
  "hewlett-packard-enterprise": "HPE",
  "bria-artificial-intelligence": "Bria AI",
  "magicschool-ai": "MagicSchool",
};

export function tileName(row: Pick<TrendCompany, "slug" | "name">) {
  return labels[row.slug] ?? row.name.replace(/ Technologies$/, "");
}

type TileProps = {
  rows: TrendCompany[];
  metric: TrendMetric;
  selected?: string;
  priorLabel: string | null;
  onSelect: (slug: string) => void;
};

export function TrendTiles(props: TileProps) {
  const { rows, metric, selected, priorLabel, onSelect } = props;
  if (rows.length > 1) {
    return (
      <div className="tm-split">
        {splitTiles(rows, metric).map(({ rows: group, weight }, index) => (
          <div key={index} className="tm-box" style={{ flexGrow: weight }}>
            <TrendTiles {...props} rows={group} />
          </div>
        ))}
      </div>
    );
  }
  const row = rows[0];
  if (!row) return null;
  const spending = metric === "spending";
  const change = spending ? row.pct : billChange(row);
  const delta = change === null ? "—" : signedChange(change, spending);
  const value = spending ? formatRankedMoney(row.amount!) : row.bills.length + (row.bills.length === 1 ? " bill" : " bills");
  const comparison = change === null ? "No comparable period" : delta + " vs " + priorLabel;
  const label = [row.name, spending ? formatMoney(row.amount) : value, comparison].join(" · ");
  return (
    <button type="button" className="tm-tile" data-tone={trendTone(change, metric)}
      aria-pressed={selected === row.slug} aria-controls="trend-details"
      aria-label={label} title={label} onClick={() => onSelect(row.slug)}>
      <CompanyLogo slug={row.slug} name={row.name} className="tm-logo" />
      <span className="tm-name">{tileName(row)}</span>
      <span className="tm-value"><span>{value}</span><strong>{delta}</strong></span>
    </button>
  );
}

export function HeatLegend({ priorLabel, hasMissing }: { priorLabel: string | null; hasMissing: boolean }) {
  if (!priorLabel) return <span>No comparable period</span>;
  return (
    <span className="tm-legend">
      Down
      <span aria-hidden="true">{[-3, -2, -1, 0, 1, 2, 3].map(n => <i key={n} data-tone={n} />)}</span>
      Up vs {priorLabel}
      {hasMissing && <><i aria-hidden="true" data-tone="missing" /> No comparison</>}
    </span>
  );
}
