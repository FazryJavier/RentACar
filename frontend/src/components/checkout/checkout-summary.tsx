import { CircleX, MapPin } from "lucide-react";
import Link from "next/link";
import { PriceBreakdown } from "@/components/car-detail/booking-card";
import { REASON_LABEL } from "@/components/car-detail/labels";
import { Skeleton } from "@/components/ui";
import type { CheckoutSelection } from "@/lib/checkout-selection";
import { formatDateTimeWib } from "@/lib/format";
import type { PublicAvailability, PublicCarDetail } from "@/lib/public-api";

/** Car, branch, WIB times and the price breakdown the booking will use. */
export function CheckoutSummary({
  car,
  selection,
  price,
  loading,
  unavailable,
}: {
  car: PublicCarDetail;
  selection: CheckoutSelection;
  price: PublicAvailability["price"] | null;
  loading: boolean;
  unavailable: PublicAvailability["reason"] | "unknown" | null;
}) {
  const image = car.thumbnail ?? car.photos[0] ?? null;
  const changeHref = `/armada/${car.slug}?${new URLSearchParams({
    branch: car.branch.slug,
    pickup_at: selection.pickupAt,
    return_at: selection.returnAt,
  }).toString()}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- car photo from /storage
          <img
            src={image.url}
            alt=""
            className="bg-surface-muted h-16 w-24 shrink-0 rounded-md object-cover"
          />
        ) : null}
        <div className="min-w-0">
          <p className="text-h4 text-text">{car.name}</p>
          <p className="text-body-sm text-text-muted flex items-center gap-1">
            <MapPin aria-hidden="true" strokeWidth={1.75} className="size-4" />
            Cabang {car.branch.name}
          </p>
        </div>
      </div>

      <dl className="text-body-sm grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="text-text-muted">Ambil</dt>
        <dd className="text-text text-right">{formatDateTimeWib(selection.pickupAt)}</dd>
        <dt className="text-text-muted">Kembali</dt>
        <dd className="text-text text-right">{formatDateTimeWib(selection.returnAt)}</dd>
      </dl>
      <Link
        href={changeHref}
        className="text-body-sm text-accent hover:text-accent-hover focus-visible:focus-ring self-start rounded-sm font-semibold"
      >
        Ubah mobil atau jadwal
      </Link>

      <div className="border-border border-t pt-4" aria-live="polite">
        {loading ? (
          <div aria-busy="true" className="flex flex-col gap-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-8 w-1/2" />
          </div>
        ) : unavailable ? (
          <p className="text-body-sm text-danger flex items-start gap-2 font-semibold">
            <CircleX aria-hidden="true" strokeWidth={1.75} className="size-5 shrink-0" />
            {unavailable === "unknown"
              ? "Ketersediaan gagal diperiksa. Muat ulang halaman."
              : `Tidak tersedia: ${REASON_LABEL[unavailable]}`}
          </p>
        ) : price ? (
          <PriceBreakdown price={price} />
        ) : null}
      </div>
    </div>
  );
}
