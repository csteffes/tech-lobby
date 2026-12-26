"use client";

import { useState, type ReactNode } from "react";

export function ExactValue({ children, detail }: { children: ReactNode; detail: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="exact-value">
      <button type="button" aria-expanded={open} title={detail}
        onClick={() => setOpen(!open)} onBlur={() => setOpen(false)}
        onKeyDown={e => { if (e.key === "Escape") setOpen(false); }}>
        {children}<span className="sr-only"> · {detail}</span>
      </button>
      {open && <span className="exact-caption" aria-hidden>{detail}</span>}
    </span>
  );
}
