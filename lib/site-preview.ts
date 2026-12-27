import type { Metadata } from "next";

export const siteDescription = "Explore the companies, bills and campaign money behind AI lobbying in Congress.";

export const sitePreview = {
  url: "/lobbied-home-v2.jpg",
  type: "image/jpeg",
  width: 1200,
  height: 630,
  alt: "The U.S. flag and Lobbied wordmark beside a blue engraving of the Capitol dome.",
};

// Keep page titles and descriptions for search, but share one undated card everywhere.
export function siteShareMetadata(url?: string) {
  const card = { title: "Lobbied", description: siteDescription, images: [sitePreview] };
  return {
    openGraph: { ...card, siteName: "Lobbied", type: "website", url },
    twitter: { ...card, card: "summary_large_image" },
  } satisfies Metadata;
}
