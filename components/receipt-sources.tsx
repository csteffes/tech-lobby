import { SourceLink } from "@/components/ui-bits";
import { receiptLinks } from "@/lib/receipt-sources";

export function ReceiptSources({ receipt, children }: {
  receipt: Parameters<typeof receiptLinks>[0]; children?: React.ReactNode;
}) {
  const links = receiptLinks(receipt);
  if (links.length === 1) return <SourceLink href={links[0].url}>{children}</SourceLink>;
  return (
    <details className="inline-block align-top">
      <summary className="cursor-pointer text-primary hover:underline">
        {children}
        <span className="block text-xs font-normal">{links.length} reports</span>
      </summary>
      <ul className="mt-1 text-xs leading-6">
        {links.map(link => <li key={link.url}><SourceLink href={link.url}>{link.label}</SourceLink></li>)}
      </ul>
    </details>
  );
}
