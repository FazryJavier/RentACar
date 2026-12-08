import { renderToStaticMarkup } from "react-dom/server";
import type { Metadata } from "next";
import { afterEach, describe, expect, it, vi } from "vitest";
import { detail } from "@/components/car-detail/__tests__/fixtures";
import { branch } from "@/components/fleet/__tests__/fixtures";
import type { PublicBranch, PublicCarDetail } from "@/lib/public-api";
import { DEFAULT_OG_IMAGE } from "@/lib/seo/metadata";

// Each test imports page modules afresh (modules are reset for env stubs); the first cold import
// can exceed the default timeout when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 60_000 });

const data = vi.hoisted(() => ({
  car: null as PublicCarDetail | null,
  branches: null as PublicBranch[] | null,
  slugs: [] as string[],
}));

vi.mock("@/lib/server/public-data", () => ({
  getPublicCar: vi.fn(async () => data.car),
  getBranches: vi.fn(async () => data.branches),
  getSitemapCarSlugs: vi.fn(async () => data.slugs),
  getHeroCarDetail: vi.fn(async () => null),
  getPopularCars: vi.fn(async () => null),
  getCategories: vi.fn(async () => null),
  getTestimonials: vi.fn(async () => null),
  getStats: vi.fn(async () => null),
  getPublicSettings: vi.fn(async () => null),
  getCredits: vi.fn(async () => null),
}));
vi.mock("next/font/google", () => ({ Plus_Jakarta_Sans: () => ({ variable: "font-sans" }) }));
vi.mock("@/components/car-detail/car-detail-page", () => ({ CarDetailPage: () => null }));
vi.mock("@/components/info/branches-view", () => ({ BranchesView: () => null }));
vi.mock("@/components/home/home-page", () => ({
  HeroSection: () => null,
  HomeSections: () => null,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  data.car = null;
  data.branches = null;
  data.slugs = [];
});

const PUBLIC_PAGES = [
  ["/", () => import("@/app/(public)/page")],
  ["/armada", () => import("@/app/(public)/armada/page")],
  ["/tentang-kami", () => import("@/app/(public)/tentang-kami/page")],
  ["/cabang", () => import("@/app/(public)/cabang/page")],
  ["/cara-sewa", () => import("@/app/(public)/cara-sewa/page")],
  ["/faq", () => import("@/app/(public)/faq/page")],
  ["/syarat-ketentuan", () => import("@/app/(public)/syarat-ketentuan/page")],
  ["/kebijakan-privasi", () => import("@/app/(public)/kebijakan-privasi/page")],
  ["/kredit", () => import("@/app/(public)/kredit/page")],
] as const;

const NOINDEX = { index: false, follow: false };

const PRIVATE_SEGMENTS = [
  ["(customer) layout", () => import("@/app/(customer)/layout")],
  ["(auth) layout", () => import("@/app/(auth)/layout")],
  ["admin (admin-auth) layout", () => import("@/app/admin/(admin-auth)/layout")],
  ["admin (panel) layout", () => import("@/app/admin/(panel)/layout")],
  ["root not-found", () => import("@/app/not-found")],
  ["public not-found", () => import("@/app/(public)/not-found")],
  ["/dev/ui", () => import("@/app/dev/ui/page")],
] as const;

async function render(node: Promise<React.ReactNode> | React.ReactNode): Promise<string> {
  return renderToStaticMarkup(<>{await node}</>);
}

function jsonLdScripts(html: string): unknown[] {
  return [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) =>
    JSON.parse(m[1] ?? "null"),
  );
}

describe("public page metadata", () => {
  it.each(PUBLIC_PAGES)("%s has a canonical URL equal to its path", async (path, load) => {
    const { metadata } = (await load()) as { metadata: Metadata };

    expect(metadata.alternates?.canonical).toBe(path);
    expect(metadata.openGraph).toMatchObject({ url: path, siteName: "RentACar", locale: "id_ID" });
    expect(metadata.twitter).toMatchObject({ card: "summary_large_image" });
    expect(metadata.openGraph?.images).toEqual([DEFAULT_OG_IMAGE]);
    expect(metadata.robots).toBeUndefined();
  });

  it("titles and descriptions are unique", async () => {
    const all = await Promise.all(
      PUBLIC_PAGES.map(async ([, load]) => ((await load()) as { metadata: Metadata }).metadata),
    );
    const titles = all.map((m) => m.title);
    const descriptions = all.map((m) => m.description);

    expect(new Set(titles).size).toBe(PUBLIC_PAGES.length);
    expect(new Set(descriptions).size).toBe(PUBLIC_PAGES.length);
    expect(descriptions.every((d) => typeof d === "string" && d.length > 0)).toBe(true);
  });
});

describe("car detail metadata", () => {
  const params = Promise.resolve({ slug: detail.slug });

  it("uses the poster, the canonical path and the daily price", async () => {
    data.car = detail;
    const { generateMetadata } = await import("@/app/(public)/armada/[slug]/page");

    const metadata = await generateMetadata({ params });

    expect(metadata.title).toBe("Toyota Fortuner 2026 — RentACar");
    expect(metadata.description).toContain("per hari");
    expect(metadata.alternates?.canonical).toBe("/armada/toyota-fortuner-2026");
    expect(metadata.openGraph?.images).toEqual([
      { url: "/storage/models/1.webp", alt: "Toyota Fortuner 2026" },
    ]);
  });

  it("falls back to the first photo, then to the default image", async () => {
    data.car = { ...detail, model_3d: null };
    const { generateMetadata } = await import("@/app/(public)/armada/[slug]/page");
    expect((await generateMetadata({ params })).openGraph?.images).toEqual([
      { url: "/storage/cars/1/a.webp", alt: "Toyota Fortuner 2026" },
    ]);

    data.car = { ...detail, model_3d: null, photos: [] };
    expect((await generateMetadata({ params })).openGraph?.images).toEqual([DEFAULT_OG_IMAGE]);
  });

  it("renders Product JSON-LD for the car", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://rentacar.example");
    data.car = detail;
    const { default: Page } = await import("@/app/(public)/armada/[slug]/page");

    const page = Page({ params }) as React.ReactElement<{ children: React.ReactElement }>;
    const inner = page.props.children;
    const html = await render(
      (inner.type as (p: unknown) => Promise<React.ReactNode>)(inner.props),
    );

    expect(jsonLdScripts(html)).toEqual([
      expect.objectContaining({
        "@type": "Product",
        url: "https://rentacar.example/armada/toyota-fortuner-2026",
      }),
    ]);
  });
});

describe("AutoRental JSON-LD", () => {
  it("is rendered on the branches page", async () => {
    data.branches = [branch];
    const { default: Page } = await import("@/app/(public)/cabang/page");

    const page = Page() as React.ReactElement<{ children: React.ReactElement }>;
    const inner = page.props.children;
    const html = await render((inner.type as () => Promise<React.ReactNode>)());

    expect(jsonLdScripts(html)).toEqual([
      expect.objectContaining({ "@type": "AutoRental", department: [expect.anything()] }),
    ]);
  });
});

describe("AutoRental JSON-LD on Beranda", () => {
  it("is rendered in its own boundary, without departments when branches fail", async () => {
    const { default: Page } = await import("@/app/(public)/page");

    const tree = Page() as React.ReactElement<{ children: React.ReactElement[] }>;
    const boundary = tree.props.children[0] as React.ReactElement<{
      children: React.ReactElement;
    }>;
    const structuredData = boundary.props.children;
    const html = await render((structuredData.type as () => Promise<React.ReactNode>)());

    const [data] = jsonLdScripts(html);
    expect(data).toMatchObject({ "@type": "AutoRental", name: "RentACar" });
    expect(data).not.toHaveProperty("department");
  });
});

describe("robots.txt", () => {
  it("disallows everything unless indexing is allowed", async () => {
    vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEXING", "false");
    const { default: robots } = await import("@/app/robots");

    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });

  it.each(["TRUE", "1", ""])("treats %j as disallowed", async (value) => {
    vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEXING", value);
    const { default: robots } = await import("@/app/robots");

    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });

  it("allows public pages and names the sitemap when indexing is allowed", async () => {
    vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEXING", "true");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://rentacar.example");
    const { default: robots } = await import("@/app/robots");

    expect(robots()).toEqual({
      rules: { userAgent: "*", allow: "/", disallow: ["/admin/", "/dev/"] },
      sitemap: "https://rentacar.example/sitemap.xml",
    });
  });
});

describe("sitemap.xml", () => {
  it("lists static pages and cars", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://rentacar.example");
    data.slugs = ["toyota-avanza-2023", "honda-brio-2024"];
    const { default: sitemap } = await import("@/app/sitemap");

    const urls = (await sitemap()).map((entry) => entry.url);

    expect(urls).toHaveLength(11);
    expect(urls).toContain("https://rentacar.example/armada/honda-brio-2024");
  });

  it("still lists the static pages when no car could be read", async () => {
    const { default: sitemap } = await import("@/app/sitemap");

    expect(await sitemap()).toHaveLength(9);
  });
});

describe("indexing switch on the root layout", () => {
  it("is noindex unless NEXT_PUBLIC_ALLOW_INDEXING is exactly true", async () => {
    vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEXING", "false");
    expect((await import("@/app/layout")).metadata.robots).toEqual(NOINDEX);

    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEXING", "true");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://rentacar.example");
    const { metadata } = await import("@/app/layout");
    expect(metadata.robots).toBeUndefined();
    expect(metadata.metadataBase?.toString()).toBe("https://rentacar.example/");
  });
});

describe("private areas", () => {
  it.each(PRIVATE_SEGMENTS)("%s is always noindex", async (_, load) => {
    vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEXING", "true");
    const { metadata } = (await load()) as { metadata: Metadata };

    expect(metadata.robots).toEqual(NOINDEX);
  });
});
