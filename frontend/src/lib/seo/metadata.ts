import type { Metadata } from "next";

export const SITE_NAME = "RentACar";

/** Default Open Graph image, served by `src/app/og/rentacar.png/route.tsx`. */
export const DEFAULT_OG_IMAGE = {
  url: "/og/rentacar.png",
  width: 1200,
  height: 630,
  alt: "RentACar — sewa mobil dengan model 3D dan catatan kondisi",
} as const;

export type PageImage = { url: string; width?: number; height?: number; alt?: string };

type PublicMetadataInput = {
  title: string;
  description: string;
  /** Path of the page without a query string, e.g. `/armada`. Used as the canonical URL. */
  path: string;
  image?: PageImage | null;
};

/**
 * Metadata for a public page: title, description, canonical URL and complete Open Graph and
 * Twitter fields. Nested metadata objects are replaced (not merged) per route segment, so every
 * page builds them here to stay consistent. Relative URLs resolve against `metadataBase`.
 */
export function publicMetadata({ title, description, path, image }: PublicMetadataInput): Metadata {
  const images = [image ?? DEFAULT_OG_IMAGE];
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      locale: "id_ID",
      type: "website",
      images,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images,
    },
  };
}
