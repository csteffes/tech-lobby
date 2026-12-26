import { cn } from "cn";

export function LogoMark({ className }: { className?: string }) {
  return (
    // The adjacent wordmark already names the site.
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/flag.svg" alt="" width={34} height={18} className={cn("shrink-0 outline outline-1 outline-black/15", className)} />
  );
}

export function Logo({
  className,
  size = "md",
}: {
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark className={size === "sm" ? "h-auto w-7" : "h-auto w-[34px]"} />
      <span
        className={cn(
          "font-heading leading-none font-extrabold text-foreground",
          size === "sm" ? "text-base tracking-tight" : "text-[22px] tracking-[-1.2px]",
        )}
      >
        Lobbied<span className="text-primary">.</span>
      </span>
    </span>
  );
}
