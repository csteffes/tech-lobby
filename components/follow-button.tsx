"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { followKey, parseFollows, type Follow } from "@/lib/watchlist";

export type { Follow } from "@/lib/watchlist";

const KEY = "congress-tracker-follows";
const EVENT = "congress-tracker-follows-changed";

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function getSnapshot() {
  try {
    return localStorage.getItem(KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

export function useFollows() {
  const raw = useSyncExternalStore(subscribe, getSnapshot, () => "[]");
  return useMemo(() => parseFollows(raw), [raw]);
}

export function FollowButton({ kind, slug, name, href, compact = false }: Follow & { compact?: boolean }) {
  const follows = useFollows();
  const [failed, setFailed] = useState(false);
  const bookmark = kind === "insight";
  const key = followKey({ kind, slug });
  const on = follows.some((f) => followKey(f) === key);
  function toggle() {
    try {
      const current = parseFollows(getSnapshot());
      const next = current.some((f) => followKey(f) === key)
        ? current.filter((f) => followKey(f) !== key)
        : [...current, { kind, slug, name, href }];
      localStorage.setItem(KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(EVENT));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  return (
    <>
      <button
        type="button"
        aria-pressed={on}
        aria-label={(bookmark ? (on ? "Remove saved insight " : "Save insight ") : (on ? "Unfollow " : "Follow ")) + name}
        title={bookmark ? (on ? "Remove from watchlist" : "Save to watchlist") : on ? "Unfollow " + name : undefined}
        onClick={toggle}
        className={compact
          ? "text-left text-[13px] font-medium text-primary hover:underline pointer-coarse:min-h-11"
          : "shrink-0 rounded-md border px-2.5 py-1 text-xs font-semibold hover:border-foreground/40 aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"}
      >
        {bookmark ? (on ? "Saved" : "Save") : (on ? "Following" : "Follow")}{compact && " " + name}
      </button>
      {failed && <span role="alert" className="text-xs">This browser blocked watchlist storage.</span>}
    </>
  );
}
