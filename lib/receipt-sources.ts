type FilingSources = {
  sourceUrl: string;
  sourceUrls?: Record<string, string>;
};

/** One link per supporting filing, never one per individual transaction. */
export function receiptLinks(receipt: FilingSources, label = "FEC report") {
  const filings = Object.entries(receipt.sourceUrls ?? {});
  return filings.length
    ? filings.map(([number, url]) => ({ label: `${label} ${number}`, url }))
    : [{ label, url: receipt.sourceUrl }];
}
