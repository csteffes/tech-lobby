type Session = { id: string; archivedCheckedAt?: string };
type Measure = { sessionId: string; status: string; lastActionDate: string | null };

// Use the source check date, even when a visitor opens an older snapshot.
// A future date alone doesn't establish that an action has happened.
export function indexStateBills<T extends Measure>(snapshot: {
  checkedAt: string;
  sessions: Session[];
  records: T[];
}) {
  const archiveDates = new Map(snapshot.sessions.map(s => [s.id, s.archivedCheckedAt]));
  return snapshot.records.map(row => {
    const archivedCheckedAt = archiveDates.get(row.sessionId);
    const future = (row.lastActionDate ?? "") > (archivedCheckedAt ?? snapshot.checkedAt);
    return { ...row, archivedCheckedAt, future, displayStatus: future ? "Future-dated" : row.status };
  }).sort((a, b) => {
    if (a.future !== b.future) return a.future ? 1 : -1;
    const byDate = (a.lastActionDate ?? "").localeCompare(b.lastActionDate ?? "");
    return a.future ? byDate : -byDate;
  });
}
