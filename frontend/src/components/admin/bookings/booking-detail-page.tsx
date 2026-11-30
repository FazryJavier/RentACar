"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Eye } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { FormAlert } from "@/components/auth/form-alert";
import { PriceBreakdown } from "@/components/car-detail/booking-card";
import {
  Badge,
  BOOKING_STATUS_BADGE,
  BookingStatusBadge,
  Button,
  EmptyState,
  Skeleton,
} from "@/components/ui";
import { mapAdminError } from "@/lib/admin-api";
import {
  adminBookingKeys,
  adminBookingsApi,
  type AdminAction,
  type AdminBooking,
  type AdminPayment,
} from "@/lib/admin-bookings";
import { ApiError } from "@/lib/api";
import { formatDateTimeWib, formatRupiah } from "@/lib/format";
import { ActionDialog } from "./action-dialog";
import { FlagBadges } from "./bookings-page";
import { ACTION_LABEL } from "./labels";
import { PaymentProof } from "./payment-proof";
import { useBookingAction } from "./use-booking-action";

const PAYMENT_STATUS: Record<
  AdminPayment["status"],
  { label: string; tone: "warning" | "success" | "danger" }
> = {
  pending: { label: "Menunggu verifikasi", tone: "warning" },
  verified: { label: "Diterima", tone: "success" },
  rejected: { label: "Ditolak", tone: "danger" },
};

const ACTOR_LABEL = { customer: "Pelanggan", admin: "Admin", system: "Sistem" } as const;

const DANGER_ACTIONS: AdminAction[] = ["reject_payment", "cancel", "reject"];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="bg-surface flex flex-col gap-4 rounded-lg p-4 shadow-sm md:p-6"
    >
      <h3 id={id} className="text-h4 text-text">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-text text-right">{children}</dd>
    </div>
  );
}

function revealError(error: unknown): string {
  const mapped = mapAdminError(error);
  return mapped.kind === "fields" ? "Gagal menampilkan nomor SIM" : mapped.message;
}

/** Masked license with an audited "show" button; the full number is never cached. */
function LicenseNumber({ booking }: { booking: AdminBooking }) {
  const [full, setFull] = useState<string | null>(null);
  const reveal = useMutation({
    mutationFn: () => adminBookingsApi.revealLicense(booking.id),
    onSuccess: (data) => setFull(data.license_number),
  });

  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-2">
      <span className="tabular">{full ?? booking.renter.license_number_masked}</span>
      {full === null ? (
        <Button
          size="sm"
          variant="ghost"
          loading={reveal.isPending}
          onClick={() => reveal.mutate()}
        >
          <Eye aria-hidden="true" strokeWidth={1.75} />
          Tampilkan
        </Button>
      ) : null}
      {reveal.isError ? (
        <span role="alert" className="text-caption text-danger">
          {revealError(reveal.error)}
        </span>
      ) : null}
    </span>
  );
}

function ActionPanel({
  booking,
  onAction,
}: {
  booking: AdminBooking;
  onAction: (action: AdminAction) => void;
}) {
  if (booking.allowed_actions.length === 0) {
    return <p className="text-body-sm text-text-muted">Tidak ada tindakan untuk status ini.</p>;
  }
  return (
    <div className="flex flex-wrap gap-2">
      {booking.allowed_actions.map((action) => (
        <Button
          key={action}
          size="sm"
          variant={DANGER_ACTIONS.includes(action) ? "secondary" : "primary"}
          onClick={() => onAction(action)}
        >
          {ACTION_LABEL[action]}
        </Button>
      ))}
    </div>
  );
}

function Payments({ booking }: { booking: AdminBooking }) {
  if (booking.payments.length === 0) {
    return <p className="text-body-sm text-text-muted">Belum ada bukti pembayaran.</p>;
  }
  return (
    <ol className="flex flex-col gap-4">
      {booking.payments.map((payment) => {
        const status = PAYMENT_STATUS[payment.status];
        return (
          <li
            key={payment.id}
            className="border-border flex flex-col gap-3 border-t pt-4 first:border-t-0 first:pt-0"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-body-sm text-text font-semibold">
                Percobaan {payment.attempt_no}
              </span>
              <Badge tone={status.tone}>{status.label}</Badge>
            </div>
            <dl className="text-body-sm flex flex-col gap-1">
              <Row label="Jumlah">{formatRupiah(payment.amount)}</Row>
              <Row label="Diunggah">{formatDateTimeWib(payment.uploaded_at)}</Row>
              {payment.reviewed_at ? (
                <Row label="Diperiksa">
                  {formatDateTimeWib(payment.reviewed_at)}
                  {payment.reviewed_by ? ` oleh ${payment.reviewed_by.name}` : null}
                </Row>
              ) : null}
              {payment.reject_reason ? (
                <Row label="Alasan tolak">{payment.reject_reason}</Row>
              ) : null}
            </dl>
            <PaymentProof
              payment={payment}
              label={`Bukti pembayaran ${booking.code} percobaan ${payment.attempt_no}`}
            />
          </li>
        );
      })}
    </ol>
  );
}

function History({ booking }: { booking: AdminBooking }) {
  return (
    <div className="overflow-x-auto">
      <table className="text-body-sm w-full min-w-xl text-left">
        <caption className="sr-only">Riwayat status pemesanan {booking.code}</caption>
        <thead className="text-text-muted">
          <tr>
            <th scope="col" className="py-2 pr-4 font-semibold">
              Waktu
            </th>
            <th scope="col" className="py-2 pr-4 font-semibold">
              Status
            </th>
            <th scope="col" className="py-2 pr-4 font-semibold">
              Oleh
            </th>
            <th scope="col" className="py-2 font-semibold">
              Alasan
            </th>
          </tr>
        </thead>
        <tbody>
          {booking.timeline.map((entry, index) => (
            <tr key={index} className="border-border border-t align-top">
              <td className="text-text tabular py-2 pr-4">{formatDateTimeWib(entry.at)}</td>
              <td className="text-text py-2 pr-4">
                {entry.from_status ? `${BOOKING_STATUS_BADGE[entry.from_status].label} → ` : null}
                {BOOKING_STATUS_BADGE[entry.to_status].label}
              </td>
              <td className="text-text py-2 pr-4">
                {ACTOR_LABEL[entry.actor_type]}
                {entry.actor_name ? ` (${entry.actor_name})` : null}
              </td>
              <td className="text-text-muted py-2">{entry.reason ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Detail({ booking }: { booking: AdminBooking }) {
  const actions = useBookingAction();
  const pending = booking.payments.find((payment) => payment.status === "pending") ?? null;
  const target = actions.target;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-h3 text-text tabular">{booking.code}</h2>
          <BookingStatusBadge status={booking.status} />
          <FlagBadges flags={booking.flags} />
        </div>
        {booking.status_reason ? (
          <p className="text-body-sm text-text-muted">Alasan status: {booking.status_reason}</p>
        ) : null}
      </div>

      <Section id="booking-actions" title="Tindakan">
        <ActionPanel
          booking={booking}
          onAction={(action) =>
            actions.open({ action, bookingId: booking.id, paymentId: pending?.id ?? null })
          }
        />
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="booking-data" title="Data pemesanan">
          <dl className="text-body-sm flex flex-col gap-2">
            <Row label="Pelanggan">{booking.customer.name}</Row>
            <Row label="Email">{booking.customer.email}</Row>
            <Row label="Telepon">{booking.customer.phone}</Row>
            <Row label="Nama penyewa">{booking.renter.name}</Row>
            <Row label="Telepon penyewa">{booking.renter.phone}</Row>
            <Row label="Nomor SIM">
              <LicenseNumber booking={booking} />
            </Row>
            <Row label="Mobil">
              <Link
                href={`/admin/mobil/${booking.car.id}`}
                className="text-accent hover:text-accent-hover focus-visible:focus-ring rounded-sm font-semibold underline"
              >
                {booking.car.name}
              </Link>{" "}
              <span className="text-text-muted">({booking.car.plate_number})</span>
            </Row>
            <Row label="Cabang">{booking.branch.name}</Row>
            <Row label="Ambil">{formatDateTimeWib(booking.pickup_at)}</Row>
            <Row label="Kembali">{formatDateTimeWib(booking.return_at)}</Row>
            {booking.actual_pickup_at ? (
              <Row label="Diambil">{formatDateTimeWib(booking.actual_pickup_at)}</Row>
            ) : null}
            {booking.actual_return_at ? (
              <Row label="Dikembalikan">{formatDateTimeWib(booking.actual_return_at)}</Row>
            ) : null}
            {booking.odometer_start !== null ? (
              <Row label="Km awal">{booking.odometer_start}</Row>
            ) : null}
            {booking.odometer_end !== null ? (
              <Row label="Km akhir">{booking.odometer_end}</Row>
            ) : null}
            {booking.return_condition_notes ? (
              <Row label="Kondisi kembali">{booking.return_condition_notes}</Row>
            ) : null}
            {booking.notes ? <Row label="Catatan pelanggan">{booking.notes}</Row> : null}
            {booking.payment_deadline && booking.status === "pending_payment" ? (
              <Row label="Batas bayar">{formatDateTimeWib(booking.payment_deadline)}</Row>
            ) : null}
          </dl>
        </Section>

        <Section id="booking-price" title="Rincian harga">
          <PriceBreakdown price={booking.price} />
        </Section>
      </div>

      <Section id="booking-payments" title="Bukti pembayaran">
        <Payments booking={booking} />
      </Section>

      <Section id="booking-history" title="Riwayat status">
        <History booking={booking} />
      </Section>

      <ActionDialog
        key={target ? `${target.action}-${target.paymentId ?? 0}` : "closed"}
        action={target?.action ?? null}
        carId={booking.car.id}
        odometerStart={booking.odometer_start}
        loading={actions.loading}
        error={actions.error}
        fieldErrors={actions.fieldErrors}
        onSubmit={actions.submit}
        onClose={actions.close}
      />
    </div>
  );
}

/** `/admin/pemesanan/[id]`: booking data, proofs, history and the actions its status allows. */
export function BookingDetailPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const valid = Number.isInteger(id) && id > 0;
  const query = useQuery({
    queryKey: adminBookingKeys.detail(id),
    queryFn: ({ signal }) => adminBookingsApi.get(id, signal),
    enabled: valid,
    retry: false,
  });

  const back = (
    <Link
      href="/admin/pemesanan"
      className="text-body-sm text-text-muted hover:text-text focus-visible:focus-ring inline-flex items-center gap-1 self-start rounded-sm"
    >
      <ArrowLeft aria-hidden="true" strokeWidth={1.75} className="size-4" />
      Daftar pemesanan
    </Link>
  );

  const notFound = !valid || (query.error instanceof ApiError && query.error.status === 404);

  return (
    <div className="flex flex-col gap-4">
      {back}
      {notFound ? (
        <EmptyState
          title="Pemesanan tidak ditemukan"
          description="Pemesanan ini tidak ada atau di luar cabang Anda."
        />
      ) : query.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-48 rounded-lg" />
          <Skeleton className="h-64 rounded-lg" />
        </div>
      ) : query.isError ? (
        <div className="flex flex-col gap-3">
          <FormAlert alert={{ tone: "danger", message: "Data pemesanan gagal dimuat." }} />
          <div>
            <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>
              Coba lagi
            </Button>
          </div>
        </div>
      ) : (
        <Detail booking={query.data} />
      )}
    </div>
  );
}
