import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-16 sm:px-6">
      <h1 className="font-heading text-4xl font-extrabold">Page not found</h1>
      <p className="text-muted-foreground">
        That page is not part of this AI lobbying tracker.
      </p>
      <Link href="/" className="text-sm underline">
        Return to the overview
      </Link>
    </main>
  );
}
