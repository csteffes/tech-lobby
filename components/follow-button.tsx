"use client";

import { useSyncExternalStore } from "react";

const KEY = "congress-tracker-follows";
const EVENT = "congress-tracker-follows-changed";

export type Follow = { kind: string; slug: string; name: string };

function read(): Follow[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

let snapshotCache = "[]";
function getSnapshot() {
  const raw = localStorage.getItem(KEY) ?? "[]";
  if (raw !== snapshotCache) snapshotCache = raw;
  return snapshotCache;
}

export function useFollows(): Follow[] {
  const raw = useSyncExternalStore(subscribe, getSnapshot, () => "[]");
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function FollowButton({ kind, slug, name }: Follow) {
  const follows = useFollows();
  const on = follows.some((f) => f.kind === kind && f.slug === slug);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        const current = read();
        const next = on ? current.filter((f) => !(f.kind === kind && f.slug === slug)) : [...current, { kind, slug, name }];
        localStorage.setItem(KEY, JSON.stringify(next));
        window.dispatchEvent(new Event(EVENT));
      }}
      className={
        on
          ? "rounded-md border border-foreground bg-foreground px-2.5 py-1 text-xs font-semibold text-background"
          : "rounded-md border border-border px-2.5 py-1 text-xs font-semibold hover:border-foreground/40"
      }
    >
      {on ? "Following" : "Follow"}
    </button>
  );
}
