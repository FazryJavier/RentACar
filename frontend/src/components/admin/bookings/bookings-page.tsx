"use client";

import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Badge,
  BOOKING_STATUS_BADGE,
  BookingStatusBadge,
  Field,
  Input,
  Select,
} from "@/components/ui";
import { useAdminList } from "@/hooks/useAdminList";
import { useCurrentAdmin } from "@/hooks/useCurrentAdmin";
import {
  adminBookingKeys,
  adminBookingsApi,
  type AdminBookingListItem,
} from "@/lib/admin-bookings";
import type { BookingStatus } from "@/lib/bookings";
import { formatDateTimeWib, formatRupiah } from "@/lib/format";
import { DataTable } from "../crud/data-table";
import { useReferenceOptions } from "../fleet/use-reference-options";
import { FLAG_LABEL } from "./labels";

const ALL = "all";

const STATUS_OPTIONS = (Object.keys(BOOKING_STATUS_BADGE) as BookingStatus[]).map((status) => ({
  value: status,
  label: BOOKING_STATUS_BADGE[status].label,
}));

const FLAG_OPTIONS = [
  { value: "needs_action", label: "Perlu tindakan" },
  { value: "proof_pending", label: FLAG_LABEL.proof_pending },
  { value: "no_show", label: FLAG_LABEL.no_show },
  { value: "overdue", label: FLAG_LABEL.overdue },
];

export function FlagBadges({ flags }: { flags: AdminBookingListItem["flags"] }) {
  const active = (Object.keys(FLAG_LABEL) as (keyof typeof FLAG_LABEL)[]).filter(
    (key) => flags[key],
  );
  if (active.length === 0) {
    return null;
  }
  return (
    <span className="flex flex-wrap gap-1">
      {active.map((key) => (
        <Badge key={key} tone={key === "proof_pending" ? "info" : "warning"}>
          {FLAG_LABEL[key]}
        </Badge>
      ))}
    </span>
  );
}

const columns: ColumnDef<AdminBookingListItem, unknown>[] = [
  {
    id: "code",
    header: "Kode",
    meta: { sticky: true },
    cell: ({ row }) => (
      <Link
        href={`/admin/pemesanan/${row.original.id}`}
        onClick={(event) => event.stopPropagation()}
        className="tabular text-text hover:text-accent focus-visible:focus-ring rounded-sm font-semibold whitespace-nowrap"
      >
        {row.original.code}
      </Link>
    ),
  },
  { id: "customer", header: "Pelanggan", cell: ({ row }) => row.original.customer.name },
  {
    id: "car",
    header: "Mobil",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{row.original.car.name}</span>
        <span className="text-caption text-text-muted">{row.original.car.plate_number}</span>
      </span>
    ),
  },
  {
    id: "schedule",
    header: "Jadwal",
    meta: { sortKey: "pickup_at" },
    cell: ({ row }) => (
      <span className="flex flex-col whitespace-nowrap">
        <span>{formatDateTimeWib(row.original.pickup_at)}</span>
        <span className="text-caption text-text-muted">
          s.d. {formatDateTimeWib(row.original.return_at)}
        </span>
      </span>
    ),
  },
  { id: "branch", header: "Cabang", cell: ({ row }) => row.original.branch.name },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => (
      <span className="flex flex-col items-start gap-1">
        <BookingStatusBadge status={row.original.status} />
        <FlagBadges flags={row.original.flags} />
      </span>
    ),
  },
  {
    id: "total",
    header: "Total",
    meta: { align: "right" },
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatRupiah(row.original.total_amount)}</span>
    ),
  },
];

/** `/admin/pemesanan`: bookings with status/branch/date/flag filters; rows open the detail. */
export function BookingsPage() {
  const router = useRouter();
  const me = useCurrentAdmin();
  const isSuperAdmin = me.status === "signed-in" && me.admin.role === "super_admin";
  const refs = useReferenceOptions({ branches: isSuperAdmin });
  const list = useAdminList<AdminBookingListItem>(
    adminBookingKeys.list,
    (params, signal) => adminBookingsApi.list(params, signal),
    { sort: "-created_at" },
  );

  const select = (key: string, label: string, choices: { value: string; label: string }[]) => (
    <Field label={label}>
      <Select
        size="sm"
        options={[{ value: ALL, label: `Semua ${label.toLowerCase()}` }, ...choices]}
        value={list.filters[key] ?? ALL}
        onValueChange={(value) =>
          list.setParams({ [`filter[${key}]`]: value === ALL ? null : value })
        }
      />
    </Field>
  );

  const date = (key: string, label: string) => (
    <Field label={label}>
      <Input
        type="date"
        size="sm"
        value={list.filters[key] ?? ""}
        onChange={(event) => list.setParams({ [`filter[${key}]`]: event.target.value || null })}
      />
    </Field>
  );

  return (
    <DataTable<AdminBookingListItem>
      columns={columns}
      list={list}
      searchLabel="Cari kode, nama penyewa, atau email"
      filters={
        <>
          {select("status", "Status", STATUS_OPTIONS)}
          {select("flag", "Penanda", FLAG_OPTIONS)}
          {isSuperAdmin ? select("branch_id", "Cabang", refs.branches) : null}
          {date("pickup_from", "Ambil dari")}
          {date("pickup_to", "Ambil sampai")}
        </>
      }
      rowName={(row) => row.code}
      onRowClick={(row) => router.push(`/admin/pemesanan/${row.id}`)}
      rowActions={() => [
        { label: "Lihat detail", onSelect: (row) => router.push(`/admin/pemesanan/${row.id}`) },
      ]}
      empty={{
        title: "Belum ada pemesanan",
        description: "Pemesanan pelanggan akan tampil di sini.",
      }}
    />
  );
}
