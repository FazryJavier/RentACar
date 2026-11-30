"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CalendarX, ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  BookingStatusBadge,
  Button,
  EmptyState,
  Pagination,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import {
  BOOKING_GROUPS,
  fetchMyBookings,
  myBookingsKey,
  type BookingGroup,
  type BookingSummary,
} from "@/lib/bookings";
import { formatDateWib, formatRupiah } from "@/lib/format";

const TAB_LABEL: Record<BookingGroup, string> = {
  active: "Aktif",
  history: "Riwayat",
  cancelled: "Dibatalkan",
};

const EMPTY_TEXT: Record<BookingGroup, string> = {
  active: "Belum ada pemesanan aktif.",
  history: "Belum ada pemesanan yang selesai, ditolak, atau kedaluwarsa.",
  cancelled: "Belum ada pemesanan yang dibatalkan.",
};

function readGroup(value: string | null): BookingGroup {
  return BOOKING_GROUPS.includes(value as BookingGroup) ? (value as BookingGroup) : "active";
}

function readPage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export function BookingListItem({ booking }: { booking: BookingSummary }) {
  const image = booking.car.thumbnail;
  return (
    <Link
      href={`/pemesanan/${booking.code}`}
      className="bg-surface focus-visible:focus-ring hover:shadow-accent ease-standard flex items-center gap-4 rounded-lg p-4 shadow-md transition-shadow duration-(--motion-base)"
    >
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- car photo from /storage
        <img
          src={image.url}
          alt=""
          loading="lazy"
          className="bg-surface-muted hidden h-16 w-24 shrink-0 rounded-md object-cover sm:block"
        />
      ) : (
        <span
          aria-hidden="true"
          className="bg-surface-muted hidden h-16 w-24 shrink-0 rounded-md sm:block"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-caption text-text-muted tabular">{booking.code}</p>
        <p className="text-body text-text truncate font-semibold">{booking.car.name}</p>
        <p className="text-body-sm text-text-muted">
          {formatDateWib(booking.pickup_at)} – {formatDateWib(booking.return_at)} ·{" "}
          {booking.branch.name}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <BookingStatusBadge status={booking.status} />
          <span className="text-body-sm text-text tabular font-semibold">
            {formatRupiah(booking.total_amount)}
          </span>
        </div>
      </div>
      <span className="text-body-sm text-accent hidden items-center gap-1 font-semibold md:inline-flex">
        Lihat detail
      </span>
      <ChevronRight
        aria-hidden="true"
        strokeWidth={1.75}
        className="text-text-muted size-5 shrink-0"
      />
    </Link>
  );
}

/** `/pemesanan`: the customer's bookings by tab, newest first, 12 per page. */
export function MyBookingsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const group = readGroup(params.get("tab"));
  const page = readPage(params.get("page"));

  const list = useQuery({
    queryKey: myBookingsKey(group, page),
    queryFn: ({ signal }) => fetchMyBookings(group, page, signal),
    placeholderData: keepPreviousData,
  });

  function navigate(next: { tab?: BookingGroup; page?: number }) {
    const query = new URLSearchParams();
    const tab = next.tab ?? group;
    const nextPage = next.page ?? (next.tab ? 1 : page);
    if (tab !== "active") {
      query.set("tab", tab);
    }
    if (nextPage > 1) {
      query.set("page", String(nextPage));
    }
    const value = query.toString();
    router.replace(value ? `${pathname}?${value}` : pathname, { scroll: false });
  }

  return (
    <div className="max-w-page mx-auto px-4 py-10 md:px-6 lg:py-12 xl:px-8">
      <h1 className="text-h2 text-text">Pemesanan Saya</h1>
      <Tabs
        value={group}
        onValueChange={(value) => navigate({ tab: readGroup(value) })}
        className="mt-6"
      >
        <TabsList aria-label="Kelompok pemesanan">
          {BOOKING_GROUPS.map((item) => (
            <TabsTrigger key={item} value={item}>
              {TAB_LABEL[item]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <section aria-live="polite" aria-busy={list.isFetching} className="mt-6 flex flex-col gap-4">
        {list.isPending ? (
          [0, 1, 2].map((index) => <Skeleton key={index} className="h-28 rounded-lg" />)
        ) : list.isError ? (
          <EmptyState
            title="Daftar pemesanan gagal dimuat"
            description="Periksa koneksi lalu coba lagi."
            action={
              <Button variant="secondary" onClick={() => list.refetch()}>
                Coba lagi
              </Button>
            }
          />
        ) : list.data.data.length === 0 ? (
          <EmptyState
            icon={CalendarX}
            title={EMPTY_TEXT[group]}
            description="Cari mobil dan buat pemesanan dari halaman Armada."
            action={
              <Button asChild>
                <Link href="/armada">Lihat Armada</Link>
              </Button>
            }
          />
        ) : (
          <>
            <ul
              className="flex flex-col gap-4"
              aria-label={`Pemesanan ${TAB_LABEL[group].toLowerCase()}`}
            >
              {list.data.data.map((booking) => (
                <li key={booking.code}>
                  <BookingListItem booking={booking} />
                </li>
              ))}
            </ul>
            <Pagination
              page={list.data.meta.page}
              totalPages={list.data.meta.total_pages}
              onPageChange={(next) => navigate({ page: next })}
              className="mt-2"
            />
          </>
        )}
      </section>
    </div>
  );
}
