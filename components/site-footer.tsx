import { formatDateShort } from "@/lib/format";
import Link from "next/link";
import { Suspense } from "react";
import { MethodLink } from "@/components/method-link";
import { Logo } from "@/components/logo";
import { snapshot } from "@/lib/snapshot";

export function SiteFooter() {
  return (
    <footer className="mt-8 border-t border-border">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-2 px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-xs leading-5 text-muted-foreground sm:px-6">
        <Logo size="sm" className="mb-1" />
        <p>
          Lobbying reports retrieved{" "}
          {formatDateShort(snapshot.retrievedAt) || "on the latest snapshot date"} from{" "}
          <a className="underline underline-offset-2" href={snapshot.sourceUrl}>
            {snapshot.sourceName}
          </a>
          .{" "}
          <Suspense fallback={<Link href="/method" className="underline underline-offset-2">Methodology</Link>}>
            <MethodLink />
          </Suspense>
        </p>
        <p>{snapshot.citation}</p>
      </div>
    </footer>
  );
}
