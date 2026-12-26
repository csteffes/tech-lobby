import { Chart, Dashboard, Portrait, Ranking } from "@/components/dashboard";
import { PartyMark } from "@/components/party-mark";
import type { PersonRow } from "@/components/people-explorer";
import { participation } from "@/lib/dashboard";

const parties = ["Democrat", "Republican", "Independent"];
const chambers = ["House", "Senate"];

type Props = {
  people: PersonRow[];
  leaders: PersonRow[];
  filters: { party: string; chamber: string; state: string; committee: string };
  onSelect: (party: string, chamber: string) => void;
  clear: () => void;
};

export function PeopleDashboard({ people, leaders, filters, onSelect, clear }: Props) {
  const { party, chamber } = filters;
  const selected = Object.values(filters).filter((value) => value !== "all");
  const columns = chambers.map((name) => ({
    name, ...participation(people.filter((p) => p.chamber === name)),
  }));
  const cells = parties.flatMap((label) => chambers.map((house) => ({
    label, house, name: `${label} · ${house}`,
    ...participation(people.filter((p) => p.party?.startsWith(label) && p.chamber === house)),
  })));
  return (
    <Dashboard chartLabel="Participation and leading sponsors" context={<>
      <span>{[people.length + " sitting members", ...selected].join(" · ")}</span>
      {selected.length > 0 && <button type="button" onClick={clear}>Reset filters</button>}
    </>} metrics={[
      { label: "Lead sponsors", value: leaders.length },
      ...columns.map((c) => ({ label: c.name + " participation", value: c.percent, detail: c.detail })),
    ]}>
      <Chart title="Participation by party" unit="Share of members" figures={cells}>
        <div className="dash-parties dash-plot">
          <span />
          {chambers.map((house) => (
            <button key={house} type="button" aria-pressed={chamber === house}
              onClick={() => onSelect(party, chamber === house ? "all" : house)}>{house}</button>
          ))}
          {parties.map((label) => (
            <div key={label} className="contents">
              <button type="button" aria-pressed={party === label}
                onClick={() => onSelect(party === label ? "all" : label, chamber)}>
                <PartyMark party={label} decorative /> {label}
              </button>
              {cells.filter((cell) => cell.label === label).map((cell) => (
                <button key={cell.name} type="button" className="dash-share" data-tip={cell.detail}
                  aria-label={[cell.percent, cell.name, cell.detail].join(", ")} disabled={!cell.total}
                  aria-pressed={label === party && cell.house === chamber}
                  onClick={() => label === party && cell.house === chamber ? onSelect("all", "all") : onSelect(label, cell.house)}>
                  {cell.percent}
                  <span className="dash-track" aria-hidden>
                    {cell.total > 0 && <span style={{ width: cell.percent }} />}
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </Chart>
      <Ranking title="Leading sponsors" unit="AI bills" empty="No lead sponsors match these filters."
        rows={leaders.slice(0, 5).map((person) => ({
          key: person.id, name: person.name, value: person.sponsored, href: `/people/${person.slug}`,
          detail: `${person.seat} · ${person.sponsored} sponsored`,
          mark: <><Portrait key={person.id} id={person.id} name={person.name} /><PartyMark party={person.party} /></>,
        }))} />
    </Dashboard>
  );
}
