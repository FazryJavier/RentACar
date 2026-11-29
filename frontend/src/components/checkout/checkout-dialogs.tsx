"use client";

import { useQuery } from "@tanstack/react-query";
import { PriceBreakdown } from "@/components/car-detail/booking-card";
import { CarCard } from "@/components/fleet/car-card";
import { Button, Dialog, DialogContent, DialogFooter, Skeleton } from "@/components/ui";
import {
  fetchSimilar,
  publicKeys,
  type PublicAvailability,
  type RentalQuery,
} from "@/lib/public-api";

export type PriceChange = { price: PublicAvailability["price"]; price_token: string };

/** 409 price_changed: the new breakdown and an explicit choice before booking again. */
export function PriceChangedDialog({
  change,
  onContinue,
  onCancel,
}: {
  change: PriceChange | null;
  onContinue: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open={change !== null} onOpenChange={(open) => !open && onCancel()}>
      {change ? (
        <DialogContent
          title="Harga sudah berubah"
          description="Harga mobil ini berubah sejak Anda membuka halaman. Periksa rincian baru sebelum melanjutkan."
        >
          <PriceBreakdown price={change.price} />
          <DialogFooter>
            <Button variant="secondary" onClick={onCancel}>
              Batal
            </Button>
            <Button onClick={onContinue}>Lanjutkan dengan harga baru</Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

/** 409 car_unavailable: apology plus up to three similar cars free for the same dates. */
export function CarTakenDialog({
  open,
  carSlug,
  rental,
  onClose,
}: {
  open: boolean;
  carSlug: string;
  rental: RentalQuery;
  onClose: () => void;
}) {
  const similar = useQuery({
    queryKey: publicKeys.similar(carSlug, rental),
    queryFn: ({ signal }) => fetchSimilar(carSlug, rental, { signal }),
    enabled: open,
  });
  const cars = (similar.data ?? []).slice(0, 3);
  const dates = new URLSearchParams({
    pickup_at: rental.pickupAt,
    return_at: rental.returnAt,
  }).toString();

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        size="form"
        title="Maaf, mobil ini baru saja dipesan"
        description="Jadwal yang Anda pilih sudah diambil pelanggan lain. Coba salah satu mobil serupa yang masih tersedia."
      >
        {similar.isPending ? (
          <div className="grid gap-4 sm:grid-cols-3" aria-busy="true">
            <Skeleton className="h-48 rounded-lg" />
            <Skeleton className="h-48 rounded-lg" />
            <Skeleton className="h-48 rounded-lg" />
          </div>
        ) : cars.length > 0 ? (
          <ul className="grid gap-4 sm:grid-cols-3" aria-label="Mobil serupa yang tersedia">
            {cars.map((car) => (
              <li key={car.slug}>
                <CarCard
                  car={car}
                  href={`/armada/${car.slug}?branch=${encodeURIComponent(car.branch.slug)}&${dates}`}
                  variant="compact"
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-text-muted">
            Belum ada mobil serupa yang tersedia untuk jadwal ini. Coba ubah tanggal di halaman
            Armada.
          </p>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
