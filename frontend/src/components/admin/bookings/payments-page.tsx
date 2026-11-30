"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Inbox } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FormAlert } from "@/components/auth/form-alert";
import { Button, EmptyState, Pagination, Skeleton } from "@/components/ui";
import { adminBookingKeys, adminPaymentsApi, type PaymentQueueItem } from "@/lib/admin-bookings";
import { formatDateTimeWib, formatRupiah } from "@/lib/format";
import { ActionDialog } from "./action-dialog";
import { PaymentProof } from "./payment-proof";
import { useBookingAction, type ActionTarget } from "./use-booking-action";

const PER_PAGE = 10;

function QueueCard({
  item,
  onAction,
}: {
  item: PaymentQueueItem;
  onAction: (target: ActionTarget) => void;
}) {
  const target = (action: ActionTarget["action"]) => ({
    action,
    bookingId: item.booking.id,
    paymentId: item.id,
  });
  return (
    <li className="bg-surface flex flex-col gap-4 rounded-lg p-4 shadow-sm md:flex-row md:p-6">
      <div className="md:w-64 md:shrink-0">
        <PaymentProof
          payment={item}
          label={`Bukti pembayaran ${item.booking.code} percobaan ${item.attempt_no}`}
        />
      </div>
      <div className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <Link
            href={`/admin/pemesanan/${item.booking.id}`}
            className="text-h4 text-text hover:text-accent focus-visible:focus-ring tabular rounded-sm"
          >
            {item.booking.code}
          </Link>
          <span className="text-body-sm text-text-muted">Percobaan {item.attempt_no}</span>
        </div>
        <dl className="text-body-sm grid gap-1 sm:grid-cols-2">
          <div>
            <dt className="text-text-muted">Pelanggan</dt>
            <dd className="text-text">{item.customer.name}</dd>
          </div>
          <div>
            <dt className="text-text-muted">Mobil</dt>
            <dd className="text-text">
              {item.car.name} ({item.car.plate_number})
            </dd>
          </div>
          <div>
            <dt className="text-text-muted">Jumlah transfer</dt>
            <dd className="text-text tabular font-semibold">{formatRupiah(item.amount)}</dd>
          </div>
          <div>
            <dt className="text-text-muted">Total pemesanan</dt>
            <dd className="text-text tabular">{formatRupiah(item.booking.total_amount)}</dd>
          </div>
          <div>
            <dt className="text-text-muted">Diunggah</dt>
            <dd className="text-text">{formatDateTimeWib(item.uploaded_at)}</dd>
          </div>
          <div>
            <dt className="text-text-muted">Ambil</dt>
            <dd className="text-text">{formatDateTimeWib(item.booking.pickup_at)}</dd>
          </div>
        </dl>
        <div className="mt-auto flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onAction(target("verify_payment"))}>
            Terima
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onAction(target("reject_payment"))}>
            Tolak
          </Button>
        </div>
      </div>
    </li>
  );
}

/** `/admin/pembayaran`: proofs waiting for verification, oldest first. */
export function PaymentsPage() {
  const [page, setPage] = useState(1);
  const actions = useBookingAction();
  const query = useQuery({
    queryKey: [adminBookingKeys.queue, page],
    queryFn: ({ signal }) =>
      adminPaymentsApi.queue({ page: String(page), per_page: String(PER_PAGE) }, signal),
    placeholderData: keepPreviousData,
  });
  const target = actions.target;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-h3 text-text">Antrean verifikasi</h2>
        <p className="text-body-sm text-text-muted">
          Bukti transfer yang menunggu diperiksa, paling lama di atas.
          {query.data ? ` ${query.data.meta.total} menunggu.` : null}
        </p>
      </div>

      {query.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          <Skeleton className="h-48 rounded-lg" />
          <Skeleton className="h-48 rounded-lg" />
        </div>
      ) : query.isError ? (
        <div className="flex flex-col gap-3">
          <FormAlert alert={{ tone: "danger", message: "Antrean pembayaran gagal dimuat." }} />
          <div>
            <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>
              Coba lagi
            </Button>
          </div>
        </div>
      ) : query.data.data.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="Tidak ada bukti yang menunggu"
          description="Semua bukti pembayaran sudah diperiksa."
        />
      ) : (
        <>
          <ul className="flex flex-col gap-4" aria-label="Bukti pembayaran menunggu verifikasi">
            {query.data.data.map((item) => (
              <QueueCard key={item.id} item={item} onAction={actions.open} />
            ))}
          </ul>
          {query.data.meta.total_pages > 1 ? (
            <Pagination
              page={page}
              totalPages={query.data.meta.total_pages}
              onPageChange={setPage}
            />
          ) : null}
        </>
      )}

      <ActionDialog
        key={target ? `${target.action}-${target.paymentId ?? 0}` : "closed"}
        action={target?.action ?? null}
        carId={0}
        odometerStart={null}
        loading={actions.loading}
        error={actions.error}
        fieldErrors={actions.fieldErrors}
        onSubmit={actions.submit}
        onClose={actions.close}
      />
    </div>
  );
}
