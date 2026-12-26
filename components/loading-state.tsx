export function LoadingState({ label }: { label: string }) {
  return (
    <main className="page-shell text-sm text-muted-foreground" aria-live="polite">
      {label}
    </main>
  );
}
