import type { Metadata } from "next";
import { Suspense } from "react";
import { HowToRentView } from "@/components/info/how-to-rent-view";
import { InfoSkeleton } from "@/components/info/info-skeleton";
import { getPublicSettings } from "@/lib/server/public-data";
import { publicMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = publicMetadata({
  title: "Cara Sewa — RentACar",
  description:
    "Langkah menyewa mobil di RentACar, syarat dokumen, ketentuan deposit, dan batas pemesanan.",
  path: "/cara-sewa",
});

async function HowToRent() {
  return <HowToRentView settings={await getPublicSettings()} />;
}

export default function HowToRentPage() {
  return (
    <Suspense fallback={<InfoSkeleton />}>
      <HowToRent />
    </Suspense>
  );
}
