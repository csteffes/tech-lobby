"use client";

import { useEffect } from "react";

// Hash targets can be inside two closed disclosure lists. Expand both when
// following a record link from a company or member profile after streaming.
export function OpenRecord() {
  useEffect(() => {
    function reveal() {
      const target = document.getElementById(location.hash.slice(1));
      if (!(target instanceof HTMLDetailsElement)) return;
      let record: HTMLDetailsElement | null = target;
      while (record) {
        record.open = true;
        record = record.parentElement?.closest("details") ?? null;
      }
      target.scrollIntoView({ block: "start" });
    }
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);
  return null;
}
