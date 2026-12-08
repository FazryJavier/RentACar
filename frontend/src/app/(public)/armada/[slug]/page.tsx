import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CarDetailPage } from "@/components/car-detail/car-detail-page";
import { CarDetailSkeleton } from "@/components/car-detail/car-detail-skeleton";
import { JsonLd } from "@/components/seo/json-ld";
import { formatRupiah } from "@/lib/format";
import type { PublicCarDetail } from "@/lib/public-api";
import { publicMetadata } from "@/lib/seo/metadata";
import { carProductJsonLd } from "@/lib/seo/structured-data";
import { getPublicCar } from "@/lib/server/public-data";

type Params = Promise<{ slug: string }>;

function carDescription(car: PublicCarDetail): string {
  return `Sewa ${car.name} (${car.category.name}) mulai ${formatRupiah(car.daily_price)} per hari di cabang ${car.branch.name}. Lihat model 3D dan catatan kondisinya.`;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const car = await getPublicCar((await params).slug);
  if (!car) {
    return { title: "Mobil tidak ditemukan — RentACar" };
  }
  const image = car.model_3d?.poster_url ?? car.photos[0]?.url;
  return publicMetadata({
    title: `${car.name} — RentACar`,
    description: carDescription(car),
    path: `/armada/${car.slug}`,
    image: image ? { url: image, alt: car.name } : null,
  });
}

async function CarDetail({ params }: { params: Params }) {
  const car = await getPublicCar((await params).slug);
  if (!car) {
    notFound();
  }
  return (
    <>
      <JsonLd data={carProductJsonLd(car, carDescription(car))} />
      <CarDetailPage car={car} />
    </>
  );
}

export default function CarDetailRoute({ params }: { params: Params }) {
  return (
    <Suspense fallback={<CarDetailSkeleton />}>
      <CarDetail params={params} />
    </Suspense>
  );
}
