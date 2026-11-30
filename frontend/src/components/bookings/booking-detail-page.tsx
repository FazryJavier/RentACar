"use client";

import { useQuery } from "@tanstack/react-query";
import { Info, SearchX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PriceBreakdown } from "@/components/car-detail/booking-card";
import { BookingStatusBadge, Button, EmptyState, Skeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { bookingKeys, fetchMyBooking, proofUrl, type MyBooking } from "@/lib/bookings";
import { formatDateTimeWib } from "@/lib/format";
import { CancelBookingDialog } from "./cancel-booking-dialog";
import { StatusTimeline } from "./status-timeline";

const PROOF_STATUS = { pending: "Menunggu verifikasi", verified: "Diterima", rejected: "Ditolak" };

function Detail({ booking }: { booking: MyBooking }) {
  const [cancelling, setCancelling] = useState(false);
  const adminOnly = booking.status === "confirmed" || booking.status === "ongoing";

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-3 lg:gap-12">
      <section aria-labelledby="timeline-title" className="flex flex-col gap-4">
        <h2 id="timeline-title" className="text-h4 text-text">
          Status
        </h2>
        <StatusTimeline booking={booking} />
      </section>

      <div className="flex flex-col gap-6 lg:col-span-2">
        <section
          aria-labelledby="details-title"
          className="bg-surface flex flex-col gap-4 rounded-lg p-6 shadow-md"
        >
          <h2 id="details-title" className="text-h4 text-text">
            {booking.car.name}
          </h2>
          <dl className="text-body-sm grid gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-text-muted">Cabang</dt>
              <dd className="text-text">{booking.branch.name}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Dibuat</dt>
              <dd className="text-text">{formatDateTimeWib(booking.created_at)}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Ambil</dt>
              <dd className="text-text">{formatDateTimeWib(booking.pickup_at)}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Kembali</dt>
              <dd className="text-text">{formatDateTimeWib(booking.return_at)}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Penyewa</dt>
              <dd className="text-text">
                {booking.renter.name} · SIM {booking.renter.license_number_masked}
              </dd>
            </div>
            {booking.notes ? (
              <div>
                <dt className="text-text-muted">Catatan</dt>
                <dd className="text-text">{booking.notes}</dd>
              </div>
            ) : null}
          </dl>
          <div className="border-border border-t pt-4">
            <PriceBreakdown price={booking.price} />
          </div>
        </section>

        {booking.payments.length > 0 ? (
          <section
            aria-labelledby="proofs-title"
            className="bg-surface flex flex-col gap-3 rounded-lg p-6 shadow-md"
          >
            <h2 id="proofs-title" className="text-h4 text-text">
              Bukti bayar
            </h2>
            <ul className="flex flex-col gap-3">
              {booking.payments.map((payment) => (
                <li key={payment.attempt_no} className="text-body-sm flex flex-col gap-1">
                  <span className="text-text">
                    Percobaan {payment.attempt_no} · {PROOF_STATUS[payment.status]} ·{" "}
                    {formatDateTimeWib(payment.uploaded_at)}
                  </span>
                  {payment.reject_reason ? (
                    <span className="text-danger">Alasan penolakan: {payment.reject_reason}</span>
                  ) : null}
                  <a
                    href={proofUrl(booking.code, payment.attempt_no)}
                    download
                    className="text-accent hover:text-accent-hover focus-visible:focus-ring self-start rounded-sm font-semibold underline"
                  >
                    Unduh bukti percobaan {payment.attempt_no}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="flex flex-wrap gap-3">
          {booking.status === "pending_payment" ? (
            <Button asChild size="lg">
              <Link href={`/pemesanan/${booking.code}/bayar`}>Bayar / Unggah bukti</Link>
            </Button>
          ) : null}
          {booking.can_cancel ? (
            <Button variant="secondary" size="lg" onClick={() => setCancelling(true)}>
              Batalkan
            </Button>
          ) : null}
        </div>
        {adminOnly ? (
          <p className="text-body-sm text-text-muted flex items-start gap-2">
            <Info aria-hidden="true" strokeWidth={1.75} className="mt-0.5 size-4 shrink-0" />
            Pemesanan yang sudah dikonfirmasi hanya bisa dibatalkan oleh admin cabang. Hubungi
            cabang {booking.branch.name}.
          </p>
        ) : null}
      </div>

      <CancelBookingDialog booking={booking} open={cancelling} onOpenChange={setCancelling} />
    </div>
  );
}

/** `/pemesanan/[kode]`: timeline, details, price, proofs and the actions allowed now. */
export function BookingDetailPage({ code }: { code: string }) {
  const booking = useQuery({
    queryKey: bookingKeys.mine(code),
    queryFn: ({ signal }) => fetchMyBooking(code, signal),
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });

  return (
    <div className="max-w-page mx-auto px-4 py-10 md:px-6 lg:py-12 xl:px-8">
      <Link
        href="/pemesanan"
        className="text-body-sm text-accent hover:text-accent-hover focus-visible:focus-ring rounded-sm font-semibold"
      >
        ← Pemesanan Saya
      </Link>
      {booking.isPending ? (
        <div aria-busy="true" className="mt-6 flex flex-col gap-4">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-64 rounded-lg" />
        </div>
      ) : booking.isError ? (
        <EmptyState
          className="mt-8"
          icon={SearchX}
          title="Pemesanan tidak ditemukan"
          description="Kode pemesanan ini tidak ada di akun Anda."
          action={
            <Button asChild variant="secondary">
              <Link href="/pemesanan">Kembali ke Pemesanan Saya</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <h1 className="text-h2 text-text tabular">{booking.data.code}</h1>
            <BookingStatusBadge status={booking.data.status} />
          </div>
          <Detail booking={booking.data} />
        </>
      )}
    </div>
  );
}
