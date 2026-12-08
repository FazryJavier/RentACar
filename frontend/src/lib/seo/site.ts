const FALLBACK_SITE_URL = "http://localhost:3000";

/**
 * The public origin of the site, from NEXT_PUBLIC_SITE_URL. Only absolute http(s) URLs are
 * accepted; anything else falls back to localhost so canonical URLs are never relative or unsafe.
 */
export function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) {
    return FALLBACK_SITE_URL;
  }
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return FALLBACK_SITE_URL;
    }
    return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
  } catch {
    return FALLBACK_SITE_URL;
  }
}

/** An absolute URL on this site for a path such as `/armada`. */
export function absoluteUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return normalized === "/" ? `${siteUrl()}/` : `${siteUrl()}${normalized}`;
}

/** Search engines may index the site only when NEXT_PUBLIC_ALLOW_INDEXING is exactly "true". */
export function indexingAllowed(): boolean {
  return process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true";
}
