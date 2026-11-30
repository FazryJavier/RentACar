"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleCheck, Copy, SearchX, TimerOff, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PriceBreakdown } from "@/components/car-detail/booking-card";
import { Badge, Button, EmptyState, Skeleton, Stepper } from "@/components/ui";
import { ApiError } from "@/lib/api";
import {
  bookingKeys,
  fetchMyBooking,
  proofUrl,
  type BookingStatus,
  type MyBooking,
} from "@/lib/bookings";
import { formatDateTimeWib, formatRupiah } from "@/lib/format";
import { ProofUpload } from "./proof-upload";
import { CHECKOUT_STEPS } from "./steps";

/** `hh:mm:ss` left until `deadline`, or null once it has passed. */
export function remaining(deadline: string, now: number): string | null {
  const ms = Date.parse(deadline) - now;
  if (!(ms > 0)) {
    return null;
  }
  const total = Math.floor(ms / 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

function Countdown({ deadline, onExpire }: { deadline: string; onExpire: () => void }) {
  const [now, setNow] = useState<number | null>(null);
  const expired = useRef(false);

  useEffect(() => {
    // The clock starts after mount so server and client render the same markup.
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const left = now === null ? null : remaining(deadline, now);

  useEffect(() => {
    // Ask the server once when time is up: it expires the booking on read.
    if (now !== null && left === null && !expired.current) {
      expired.current = true;
      onExpire();
    }
  }, [now, left, onExpire]);

  return (
    <div className="flex flex-col gap-1">
      <p className="text-body-sm text-text-muted">
        Bayar sebelum <strong className="text-text">{formatDateTimeWib(deadline)}</strong>
      </p>
      {now !== null ? (
        <p className="text-price-lg text-text tabular" aria-hidden="true">
          {left ?? "Waktu habis"}
        </p>
      ) : null}
    </div>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      <Copy aria-hidden="true" strokeWidth={1.75} />
      {copied ? "Tersalin" : `Salin ${label}`}
    </Button>
  );
}

const STATUS_LABEL: Record<BookingStatus, string> = {
  pending_payment: "Menunggu pembayaran",
  pending_verification: "Menunggu verifikasi",
  confirmed: "Dikonfirmasi",
  ongoing: "Berjalan",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  rejected: "Ditolak",
  expired: "Kedaluwarsa",
};

function TransferDetails({ booking }: { booking: MyBooking }) {
  const instructions = booking.payment_instructions;
  if (!instructions) {
    return null;
  }
  return (
    <div className="bg-surface flex flex-col gap-4 rounded-lg p-6 shadow-md">
      <h2 id="transfer-title" className="text-h4 text-text">
        Transfer ke rekening (fiktif)
      </h2>
      <dl className="text-body grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-text-muted">Bank</dt>
          <dd className="text-text font-semibold">{instructions.bank}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-text-muted">Nomor rekening</dt>
          <dd className="text-text tabular flex items-center gap-2 font-semibold">
            {instructions.account_number}
            <CopyButton value={instructions.account_number} label="nomor rekening" />
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-text-muted">Atas nama</dt>
          <dd className="text-text font-semibold">{instructions.account_holder}</dd>
        </div>
        <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <dt className="text-text-muted">Jumlah</dt>
          <dd className="text-price-lg text-text tabular flex items-center gap-2">
            {formatRupiah(instructions.amount)}
            <CopyButton value={String(instructions.amount)} label="jumlah" />
          </dd>
        </div>
      </dl>
    </div>
  );
}

function RejectionNotice({ booking }: { booking: MyBooking }) {
  const rejected = booking.payments.filter((payment) => payment.status === "rejected");
  const latest = rejected.at(-1);
  if (!latest) {
    return null;
  }
  return (
    <div
      role="status"
      className="bg-danger-bg text-danger flex flex-col gap-1 rounded-md px-4 py-3"
    >
      <p className="text-body-sm font-semibold">Bukti sebelumnya ditolak admin</p>
      {latest.reject_reason ? <p className="text-body-sm">Alasan: {latest.reject_reason}</p> : null}
      <p className="text-body-sm">
        Sisa kesempatan {booking.attempts_left}/{booking.max_attempts}
      </p>
    </div>
  );
}

function PendingPayment({ booking, onExpire }: { booking: MyBooking; onExpire: () => void }) {
  return (
    <>
      <div
        role="note"
        className="bg-warning-bg text-warning text-body-sm flex items-start gap-2 rounded-md px-4 py-3 font-semibold"
      >
        <TriangleAlert aria-hidden="true" strokeWidth={1.75} className="mt-0.5 size-4 shrink-0" />
        Simulasi — jangan transfer uang sungguhan
      </div>
      {booking.payment_deadline ? (
        <Countdown deadline={booking.payment_deadline} onExpire={onExpire} />
      ) : null}
      <TransferDetails booking={booking} />
      <RejectionNotice booking={booking} />
      <ProofUpload booking={booking} />
    </>
  );
}

function PendingVerification({ booking }: { booking: MyBooking }) {
  const latest = booking.payments.at(-1);
  return (
    <div className="bg-surface flex flex-col gap-3 rounded-lg p-6 shadow-md">
      <p className="text-h4 text-text flex items-center gap-2">
        <CircleCheck aria-hidden="true" strokeWidth={1.75} className="text-success size-6" />
        Bukti diterima — menunggu verifikasi admin
      </p>
      <p className="text-body-sm text-text-muted">
        Kami akan memeriksa bukti transfer Anda. Status pemesanan berubah setelah diverifikasi.
      </p>
      {latest ? (
        <a
          href={proofUrl(booking.code, latest.attempt_no)}
          download
          className="text-body-sm text-accent hover:text-accent-hover focus-visible:focus-ring self-start rounded-sm font-semibold underline"
        >
          Unduh bukti yang dikirim (percobaan {latest.attempt_no})
        </a>
      ) : null}
    </div>
  );
}

function Expired() {
  return (
    <EmptyState
      icon={TimerOff}
      title="Waktu pembayaran habis"
      description="Pemesanan ini kedaluwarsa karena belum dibayar sampai batas waktu. Jadwal mobil sudah dilepas."
      action={
        <Button asChild>
          <Link href="/armada">Cari mobil lagi</Link>
        </Button>
      }
    />
  );
}

function PaymentState({ booking, onExpire }: { booking: MyBooking; onExpire: () => void }) {
  switch (booking.status) {
    case "pending_payment":
      return <PendingPayment booking={booking} onExpire={onExpire} />;
    case "pending_verification":
      return <PendingVerification booking={booking} />;
    case "expired":
      return <Expired />;
    default:
      return (
        <p className="text-body text-text-muted">
          Status pemesanan: <strong className="text-text">{STATUS_LABEL[booking.status]}</strong>
          {booking.status_reason ? ` — ${booking.status_reason}` : null}
        </p>
      );
  }
}

function PaymentDetails({ booking, onExpire }: { booking: MyBooking; onExpire: () => void }) {
  return (
    <div className="grid gap-8 lg:grid-cols-3 lg:gap-12">
      <section aria-labelledby="payment-state" className="flex flex-col gap-6 lg:col-span-2">
        <h2 id="payment-state" className="sr-only">
          Status pembayaran
        </h2>
        <Badge
          tone={booking.status === "expired" ? "danger" : "warning"}
          size="md"
          className="self-start"
        >
          {STATUS_LABEL[booking.status]}
        </Badge>
        <PaymentState booking={booking} onExpire={onExpire} />
      </section>

      <aside
        aria-labelledby="booking-summary"
        className="bg-surface flex flex-col gap-4 rounded-lg p-6 shadow-md"
      >
        <h2 id="booking-summary" className="text-h4 text-text">
          {booking.car.name}
        </h2>
        <dl className="text-body-sm flex flex-col gap-2">
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">Cabang</dt>
            <dd className="text-text text-right">{booking.branch.name}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">Ambil</dt>
            <dd className="text-text text-right">{formatDateTimeWib(booking.pickup_at)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">Kembali</dt>
            <dd className="text-text text-right">{formatDateTimeWib(booking.return_at)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">Penyewa</dt>
            <dd className="text-text text-right">{booking.renter.name}</dd>
          </div>
        </dl>
        <div className="border-border border-t pt-4">
          <PriceBreakdown price={booking.price} />
        </div>
      </aside>
    </div>
  );
}

/** `/pemesanan/[kode]/bayar`: booking code, simulated transfer details and the deadline. */
export function PaymentPage({ code }: { code: string }) {
  const booking = useQuery({
    queryKey: bookingKeys.mine(code),
    queryFn: ({ signal }) => fetchMyBooking(code, signal),
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });
  const { refetch: reload } = booking;
  const refetch = useCallback(() => void reload(), [reload]);

  return (
    <div className="max-w-page mx-auto px-4 pt-8 pb-16 md:px-6 xl:px-8">
      <Stepper steps={CHECKOUT_STEPS} current={3} />
      {booking.isPending ? (
        <div aria-busy="true" className="mt-8 flex flex-col gap-4">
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
              <Link href="/armada">Lihat Armada</Link>
            </Button>
          }
        />
      ) : (
        <>
          <h1 className="text-h2 text-text mt-6">
            Pembayaran <span className="text-accent tabular">{booking.data.code}</span>
          </h1>
          <p className="text-body text-text-muted mt-2">
            {booking.data.status === "pending_payment"
              ? "Selesaikan pembayaran simulasi sebelum batas waktu, lalu unggah buktinya."
              : "Ringkasan pembayaran pemesanan Anda."}
          </p>
          <Link
            href={`/pemesanan/${booking.data.code}`}
            className="text-body-sm text-accent hover:text-accent-hover focus-visible:focus-ring mt-2 inline-flex rounded-sm font-semibold"
          >
            Lihat detail pemesanan
          </Link>
          <div className="mt-8">
            <PaymentDetails booking={booking.data} onExpire={refetch} />
          </div>
        </>
      )}
    </div>
  );
}
