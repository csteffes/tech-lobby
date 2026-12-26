import type { ReactNode } from "react";
import { cn } from "cn";

export function ScrollRow({
  children,
  className,
  wrap = false,
}: {
  children: ReactNode;
  className?: string;
  wrap?: boolean;
}) {
  if (wrap) {
    return (
      <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1", className)}>
        {children}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "scrollbar-none -mx-4 overflow-x-auto px-4 sm:mx-0 sm:overflow-visible sm:px-0",
        className,
      )}
    >
      <div className="flex w-max min-w-full items-center gap-x-4 pb-0.5 pr-1 sm:w-auto sm:flex-wrap sm:gap-y-2 sm:pr-0">
        {children}
      </div>
    </div>
  );
}
