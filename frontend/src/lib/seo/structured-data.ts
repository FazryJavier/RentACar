import type { PublicBranch, PublicCarDetail } from "@/lib/public-api";
import { SITE_NAME } from "./metadata";
import { absoluteUrl, siteUrl } from "./site";

const DAYS = [
  "https://schema.org/Monday",
  "https://schema.org/Tuesday",
  "https://schema.org/Wednesday",
  "https://schema.org/Thursday",
  "https://schema.org/Friday",
  "https://schema.org/Saturday",
  "https://schema.org/Sunday",
];

const COMPANY_DESCRIPTION =
  "Proyek demo penyewaan mobil dengan model 3D dan catatan kondisi. Semua transaksi adalah simulasi.";

/** An absolute URL for a value that may be a site-relative path such as `/storage/…`. */
export function toAbsoluteUrl(url: string): string {
  return /^https?:\/\//i.test(url) ? url : absoluteUrl(url);
}

/** `08:00:00` → `08:00`. */
function hourMinute(time: string): string {
  return time.slice(0, 5);
}

function branchJsonLd(branch: PublicBranch) {
  return {
    "@type": "AutoRental",
    name: branch.name,
    telephone: branch.phone,
    address: {
      "@type": "PostalAddress",
      streetAddress: branch.address,
      addressLocality: branch.city,
      addressCountry: "ID",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: Number(branch.latitude),
      longitude: Number(branch.longitude),
    },
    openingHoursSpecification: {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: DAYS,
      opens: hourMinute(branch.opening_time),
      closes: hourMinute(branch.closing_time),
    },
  };
}

/** The company with its branches as departments; branches are left out when unknown. */
export function autoRentalJsonLd(branches: PublicBranch[] | null) {
  return {
    "@context": "https://schema.org",
    "@type": "AutoRental",
    name: SITE_NAME,
    url: siteUrl(),
    description: COMPANY_DESCRIPTION,
    ...(branches && branches.length > 0 ? { department: branches.map(branchJsonLd) } : {}),
  };
}

/** A rentable car as a Product with a per-day Offer. Uses public API fields only. */
export function carProductJsonLd(car: PublicCarDetail, description: string) {
  const url = absoluteUrl(`/armada/${car.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: car.name,
    description,
    ...(car.photos.length > 0
      ? { image: car.photos.map((photo) => toAbsoluteUrl(photo.url)) }
      : {}),
    brand: { "@type": "Brand", name: car.brand.name },
    category: car.category.name,
    sku: car.slug,
    url,
    offers: {
      "@type": "Offer",
      price: car.daily_price,
      priceCurrency: "IDR",
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: car.daily_price,
        priceCurrency: "IDR",
        unitCode: "DAY",
      },
      availability: "https://schema.org/InStock",
      url,
      seller: { "@type": "AutoRental", name: car.branch.name },
    },
  };
}
