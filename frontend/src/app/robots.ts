import type { MetadataRoute } from "next";
import { absoluteUrl, indexingAllowed } from "@/lib/seo/site";

/**
 * Crawling follows NEXT_PUBLIC_ALLOW_INDEXING. Customer and login pages stay crawlable so that
 * their `noindex` tag can be read; the admin panel and the dev gallery are disallowed.
 */
export default function robots(): MetadataRoute.Robots {
  if (!indexingAllowed()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin/", "/dev/"] },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
