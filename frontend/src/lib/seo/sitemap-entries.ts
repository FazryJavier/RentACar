import type { MetadataRoute } from "next";
import type { PageMeta } from "@/lib/api";
import { absoluteUrl } from "./site";

/** Public pages that do not depend on data, in navigation order. */
export const STATIC_PUBLIC_PATHS = [
  "/",
  "/armada",
  "/tentang-kami",
  "/cabang",
  "/cara-sewa",
  "/faq",
  "/syarat-ketentuan",
  "/kebijakan-privasi",
  "/kredit",
] as const;

export const SITEMAP_PAGE_SIZE = 48;
export const SITEMAP_MAX_PAGES = 50;

type CarPage = { data: { slug: string }[]; meta: PageMeta };

/**
 * Reads every page of the public catalogue (up to `maxPages`) and returns the car slugs. A failed
 * request stops the loop and keeps what was already collected, so the sitemap still renders.
 */
export async function collectCarSlugs(
  fetchPage: (page: number) => Promise<CarPage>,
  maxPages: number = SITEMAP_MAX_PAGES,
): Promise<string[]> {
  const slugs: string[] = [];
  for (let page = 1; page <= maxPages; page++) {
    let result: CarPage;
    try {
      result = await fetchPage(page);
    } catch {
      break;
    }
    slugs.push(...result.data.map((car) => car.slug));
    if (page >= result.meta.total_pages) {
      break;
    }
  }
  return slugs;
}

/** Sitemap entries for the static public pages followed by every car detail page. */
export function sitemapEntries(carSlugs: readonly string[]): MetadataRoute.Sitemap {
  return [
    ...STATIC_PUBLIC_PATHS.map((path) => ({ url: absoluteUrl(path) })),
    ...carSlugs.map((slug) => ({ url: absoluteUrl(`/armada/${encodeURIComponent(slug)}`) })),
  ];
}
