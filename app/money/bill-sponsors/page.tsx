import Link from "next/link";
import { HomePac } from "@/components/home-pac";

export const metadata = {
  title: "PAC gifts to AI bill sponsors · Lobbied",
  description: "Compare lobbying reports naming AI bills with campaign contributions from company PACs to the bills’ sponsors.",
};

export default function BillSponsorsPage() {
  return (
    <main className="page-shell gap-3">
      <Link href="/money" className="home-link inline-flex min-h-11 items-center self-start">← Campaign money</Link>
      <HomePac />
    </main>
  );
}
