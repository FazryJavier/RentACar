import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { detail } from "@/components/car-detail/__tests__/fixtures";
import { branch } from "@/components/fleet/__tests__/fixtures";
import { serializeJsonLd } from "@/components/seo/json-ld";
import { DEFAULT_OG_IMAGE, publicMetadata } from "../metadata";
import { OG_COLOR_TOKENS, OG_COLORS } from "../og-colors";
import {
  collectCarSlugs,
  SITEMAP_MAX_PAGES,
  sitemapEntries,
  STATIC_PUBLIC_PATHS,
} from "../sitemap-entries";
import { absoluteUrl, indexingAllowed, siteUrl } from "../site";
import { autoRentalJsonLd, carProductJsonLd, toAbsoluteUrl } from "../structured-data";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("siteUrl", () => {
  it.each([
    ["https://rentacar.example", "https://rentacar.example"],
    ["https://rentacar.example/", "https://rentacar.example"],
    ["  http://localhost:4000  ", "http://localhost:4000"],
    ["https://example.test/demo/", "https://example.test/demo"],
  ])("accepts %s", (value, expected) => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", value);
    expect(siteUrl()).toBe(expected);
  });

  it.each(["", "   ", "/relative", "rentacar.example", "javascript:alert(1)", "ftp://x.test"])(
    "falls back to localhost for %j",
    (value) => {
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", value);
      expect(siteUrl()).toBe("http://localhost:3000");
    },
  );

  it("builds absolute URLs", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://rentacar.example/");
    expect(absoluteUrl("/faq")).toBe("https://rentacar.example/faq");
    expect(absoluteUrl("faq")).toBe("https://rentacar.example/faq");
    expect(absoluteUrl("/")).toBe("https://rentacar.example/");
  });
});

describe("indexingAllowed", () => {
  it.each([
    ["true", true],
    ["false", false],
    ["TRUE", false],
    ["1", false],
    ["", false],
  ])("%j → %s", (value, expected) => {
    vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEXING", value);
    expect(indexingAllowed()).toBe(expected);
  });
});

describe("publicMetadata", () => {
  it("sets canonical, Open Graph and Twitter fields with the default image", () => {
    const metadata = publicMetadata({
      title: "FAQ — RentACar",
      description: "Tanya",
      path: "/faq",
    });

    expect(metadata.alternates).toEqual({ canonical: "/faq" });
    expect(metadata.openGraph).toEqual({
      title: "FAQ — RentACar",
      description: "Tanya",
      url: "/faq",
      siteName: "RentACar",
      locale: "id_ID",
      type: "website",
      images: [DEFAULT_OG_IMAGE],
    });
    expect(metadata.twitter).toEqual({
      card: "summary_large_image",
      title: "FAQ — RentACar",
      description: "Tanya",
      images: [DEFAULT_OG_IMAGE],
    });
    expect(DEFAULT_OG_IMAGE).toMatchObject({ width: 1200, height: 630 });
  });

  it("uses a given image", () => {
    const image = { url: "/storage/a.webp", alt: "Mobil" };
    const metadata = publicMetadata({ title: "A", description: "B", path: "/armada/a", image });

    expect(metadata.openGraph).toMatchObject({ images: [image] });
    expect(metadata.twitter).toMatchObject({ images: [image] });
  });
});

describe("OG image colours", () => {
  it("match the Design System tokens", () => {
    const css = readFileSync(resolve(__dirname, "../../../styles/tokens.css"), "utf8");
    for (const [key, token] of Object.entries(OG_COLOR_TOKENS)) {
      const match = css.match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})`));
      expect(match?.[1]?.toLowerCase(), token).toBe(OG_COLORS[key as keyof typeof OG_COLORS]);
    }
  });
});

describe("sitemap entries", () => {
  const page = (slugs: string[], current: number, totalPages: number) => ({
    data: slugs.map((slug) => ({ slug })),
    meta: { page: current, per_page: 48, total: 0, total_pages: totalPages },
  });

  it("lists the static pages and the cars as absolute URLs", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://rentacar.example");
    const urls = sitemapEntries(["toyota-avanza-2023"]).map((entry) => entry.url);

    expect(urls).toHaveLength(STATIC_PUBLIC_PATHS.length + 1);
    expect(urls[0]).toBe("https://rentacar.example/");
    expect(urls).toContain("https://rentacar.example/kredit");
    expect(urls.at(-1)).toBe("https://rentacar.example/armada/toyota-avanza-2023");
    const privatePath =
      /\/(admin|pemesanan|checkout|profil|masuk|daftar|lupa-kata-sandi|atur-ulang-kata-sandi|dev)\b/;
    expect(urls.some((url) => privatePath.test(url))).toBe(false);
  });

  it("reads every page of cars", async () => {
    const fetchPage = vi.fn(async (n: number) =>
      n === 1
        ? page(
            Array.from({ length: 48 }, (_, i) => `car-${i}`),
            1,
            2,
          )
        : page(["car-48", "car-49"], 2, 2),
    );

    const slugs = await collectCarSlugs(fetchPage);

    expect(slugs).toHaveLength(50);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("stops at the page cap", async () => {
    const fetchPage = vi.fn(async (n: number) => page([`car-${n}`], n, 999));

    const slugs = await collectCarSlugs(fetchPage);

    expect(fetchPage).toHaveBeenCalledTimes(SITEMAP_MAX_PAGES);
    expect(slugs).toHaveLength(SITEMAP_MAX_PAGES);
  });

  it("keeps what it has when a request fails", async () => {
    const fetchPage = vi.fn(async (n: number) => {
      if (n === 2) {
        throw new Error("down");
      }
      return page(["car-a"], n, 3);
    });

    expect(await collectCarSlugs(fetchPage)).toEqual(["car-a"]);
  });

  it("returns no cars when the first request fails", async () => {
    expect(await collectCarSlugs(() => Promise.reject(new Error("down")))).toEqual([]);
  });
});

describe("JSON-LD", () => {
  it("escapes < so data cannot close the script element", () => {
    const html = serializeJsonLd({ name: "</script><script>alert(1)</script>" });

    expect(html).not.toContain("</script>");
    expect(html).toContain("\\u003c/script>");
    expect(JSON.parse(html)).toEqual({ name: "</script><script>alert(1)</script>" });
  });

  it("describes the company with its branches", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://rentacar.example");
    const data = autoRentalJsonLd([branch, { ...branch, slug: "b", opening_time: "08:30:00" }]);

    expect(data).toMatchObject({
      "@context": "https://schema.org",
      "@type": "AutoRental",
      name: "RentACar",
      url: "https://rentacar.example",
    });
    expect(data.department).toHaveLength(2);
    expect(data.department?.[0]).toEqual({
      "@type": "AutoRental",
      name: "Jakarta Selatan",
      telephone: "6221000000",
      address: {
        "@type": "PostalAddress",
        streetAddress: "Jl. Contoh 1",
        addressLocality: "Jakarta",
        addressCountry: "ID",
      },
      geo: { "@type": "GeoCoordinates", latitude: -6.2, longitude: 106.8 },
      openingHoursSpecification: expect.objectContaining({
        opens: "07:00",
        closes: "21:00",
        dayOfWeek: expect.arrayContaining(["https://schema.org/Sunday"]),
      }),
    });
    expect(data.department?.[1]?.openingHoursSpecification.opens).toBe("08:30");
  });

  it.each([null, []])("leaves departments out when branches are %j", (branches) => {
    expect(autoRentalJsonLd(branches)).not.toHaveProperty("department");
  });

  it("describes a car as a Product with a daily Offer and public fields only", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://rentacar.example");
    const data = carProductJsonLd(detail, "Sewa Toyota Fortuner");

    expect(data).toMatchObject({
      "@type": "Product",
      name: "Toyota Fortuner 2026",
      description: "Sewa Toyota Fortuner",
      image: [
        "https://rentacar.example/storage/cars/1/a.webp",
        "https://rentacar.example/storage/cars/1/b.webp",
      ],
      brand: { "@type": "Brand", name: "Toyota" },
      category: "SUV",
      sku: "toyota-fortuner-2026",
      url: "https://rentacar.example/armada/toyota-fortuner-2026",
      offers: {
        "@type": "Offer",
        price: detail.daily_price,
        priceCurrency: "IDR",
        priceSpecification: { unitCode: "DAY", priceCurrency: "IDR" },
        availability: "https://schema.org/InStock",
        seller: { "@type": "AutoRental", name: "Jakarta Selatan" },
      },
    });
    const json = JSON.stringify(data);
    for (const field of ["plate", "conditions", "odometer", '"id"', "position", "latitude"]) {
      expect(json).not.toContain(field);
    }
  });

  it("omits images for a car without photos and keeps absolute URLs as they are", () => {
    expect(carProductJsonLd({ ...detail, photos: [] }, "x")).not.toHaveProperty("image");
    expect(toAbsoluteUrl("https://cdn.example/a.webp")).toBe("https://cdn.example/a.webp");
  });
});
