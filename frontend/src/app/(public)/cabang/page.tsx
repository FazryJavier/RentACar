import type { Metadata } from "next";
import { Suspense } from "react";
import { BranchesView } from "@/components/info/branches-view";
import { InfoSkeleton } from "@/components/info/info-skeleton";
import { JsonLd } from "@/components/seo/json-ld";
import { publicMetadata } from "@/lib/seo/metadata";
import { autoRentalJsonLd } from "@/lib/seo/structured-data";
import { getBranches } from "@/lib/server/public-data";

export const metadata: Metadata = publicMetadata({
  title: "Cabang — RentACar",
  description: "Alamat, jam operasional, nomor telepon, dan peta lokasi cabang RentACar.",
  path: "/cabang",
});

async function Branches() {
  const branches = await getBranches();
  return (
    <>
      <JsonLd data={autoRentalJsonLd(branches)} />
      <BranchesView branches={branches} />
    </>
  );
}

export default function BranchesPage() {
  return (
    <Suspense fallback={<InfoSkeleton />}>
      <Branches />
    </Suspense>
  );
}
