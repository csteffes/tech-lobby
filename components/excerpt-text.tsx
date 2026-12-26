import { excerptAroundMatch } from "@/lib/excerpt";

export function ExcerptText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const excerpt = excerptAroundMatch(text || "");
  if (!excerpt.window) {
    return <p className={className}>No specific-issue text on this filing.</p>;
  }
  return (
    <p className={className}>
      {excerpt.parts.map((part, index) =>
        part.match ? (
          <mark key={index} className="bg-primary/15 px-0.5 text-foreground">
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
      {excerpt.matched ? null : (
        <span className="mt-1 block text-xs text-muted-foreground">
          The stored excerpt is the opening of the issue text and does not include the AI phrase. Open the original filing for the full text.
        </span>
      )}
    </p>
  );
}
