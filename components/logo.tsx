import { cn } from "cn";

export function LogoMark({ className }: { className?: string }) {
  return (
    // Full-proportion flag. The header wordmark already names the site.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/flag.svg"
      alt=""
      width={53}
      height={28}
      className={cn(
        "h-7 w-auto shrink-0 outline outline-1 outline-black/15",
        className,
      )}
    />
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
    <span className={cn("inline-flex items-center", size === "sm" ? "gap-2" : "gap-2.5", className)}>
      <LogoMark className={size === "sm" ? "h-5" : "h-7"} />
      <span
        className={cn(
          "font-heading leading-none font-extrabold tracking-tight text-foreground",
          size === "sm" ? "text-base" : "text-[1.35rem]",
        )}
      >
        Lobbied<span className="text-primary">.</span>
      </span>
    </span>
  );
}
