import type { MetadataRoute } from "next";
import { sitemapEntries } from "@/lib/seo/sitemap-entries";
import { getSitemapCarSlugs } from "@/lib/server/public-data";

/** Static public pages plus every active car; private areas are never listed. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return sitemapEntries(await getSitemapCarSlugs());
}
