"use client";

import { useRouter } from "next/navigation";

export function FilterSelect({
  label,
  value,
  options,
  compact = false,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; href: string }[];
  compact?: boolean;
}) {
  const router = useRouter();
  const id = `filter-${label.toLowerCase().replace(/\s+/g, "-")}`;

  return (
    <label className="flex min-w-0 flex-col gap-1" htmlFor={id}>
      <span className={compact ? "sr-only" : "text-[11px] font-medium tracking-wide text-muted-foreground uppercase"}>{label}</span>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          const next = options.find((option) => option.value === event.target.value);
          if (next) router.push(next.href, { scroll: false });
        }}
        className="h-11 min-w-0 cursor-pointer rounded-md border border-input bg-background px-2 text-[15px] font-medium text-foreground hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:text-[13px] pointer-coarse:text-base"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
