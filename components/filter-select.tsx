"use client";

import { useRouter } from "next/navigation";

export function FilterSelect({
  label,
  value,
  options,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; href: string }[];
}) {
  const router = useRouter();
  const id = `filter-${label.toLowerCase().replace(/\s+/g, "-")}`;

  return (
    <label className="flex min-w-0 flex-col gap-1" htmlFor={id}>
      <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</span>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          const next = options.find((option) => option.value === event.target.value);
          if (next) router.push(next.href);
        }}
        className="h-9 min-w-[10.5rem] rounded-md border border-input bg-background px-2.5 text-sm text-foreground outline-none hover:border-foreground/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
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
