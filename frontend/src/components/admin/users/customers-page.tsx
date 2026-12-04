"use client";

import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Field, Select } from "@/components/ui";
import { useAdminList } from "@/hooks/useAdminList";
import { adminUserKeys, customersApi, type AdminCustomerListItem } from "@/lib/admin-users";
import { formatDateTimeWib } from "@/lib/format";
import { DataTable } from "../crud/data-table";
import { CustomerStatusBadge, DASH } from "./labels";

const ALL = "all";

const STATUS_OPTIONS = [
  { value: ALL, label: "Semua status" },
  { value: "active", label: "Aktif" },
  { value: "blocked", label: "Diblokir" },
];

const columns: ColumnDef<AdminCustomerListItem, unknown>[] = [
  {
    id: "name",
    header: "Nama",
    meta: { sortKey: "name", sticky: true },
    cell: ({ row }) => (
      <Link
        href={`/admin/pelanggan/${row.original.id}`}
        onClick={(event) => event.stopPropagation()}
        className="text-text hover:text-accent focus-visible:focus-ring rounded-sm font-semibold"
      >
        {row.original.name}
      </Link>
    ),
  },
  { accessorKey: "email", header: "Email" },
  {
    id: "phone",
    header: "Telepon",
    cell: ({ row }) => <span className="tabular">{row.original.phone_masked}</span>,
  },
  {
    id: "license",
    header: "Nomor SIM",
    cell: ({ row }) => (
      <span className="tabular">{row.original.license_number_masked ?? DASH}</span>
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <CustomerStatusBadge blocked={row.original.is_blocked} />,
  },
  {
    id: "bookings",
    header: "Pemesanan",
    meta: { align: "right" },
    cell: ({ row }) => <span className="tabular">{row.original.bookings_count}</span>,
  },
  {
    id: "last_login",
    header: "Login terakhir",
    meta: { sortKey: "last_login_at" },
    cell: ({ row }) => (
      <span className="whitespace-nowrap">
        {row.original.last_login_at ? formatDateTimeWib(row.original.last_login_at) : DASH}
      </span>
    ),
  },
];

/** `/admin/pelanggan`: customers with search and a status filter; names open the detail. */
export function CustomersPage() {
  const router = useRouter();
  const list = useAdminList<AdminCustomerListItem>(
    adminUserKeys.customers,
    (params, signal) => customersApi.list(params, signal),
    { sort: "-created_at" },
  );
  const open = (row: AdminCustomerListItem) => router.push(`/admin/pelanggan/${row.id}`);

  return (
    <DataTable<AdminCustomerListItem>
      columns={columns}
      list={list}
      searchLabel="Cari nama, email, atau telepon"
      filters={
        <Field label="Status">
          <Select
            size="sm"
            options={STATUS_OPTIONS}
            value={list.filters.status ?? ALL}
            onValueChange={(value) =>
              list.setParams({ "filter[status]": value === ALL ? null : value })
            }
          />
        </Field>
      }
      rowName={(row) => row.name}
      onRowClick={open}
      rowActions={() => [{ label: "Lihat detail", onSelect: open }]}
      empty={{
        title: "Belum ada pelanggan",
        description: "Pelanggan yang mendaftar akan tampil di sini.",
      }}
    />
  );
}
