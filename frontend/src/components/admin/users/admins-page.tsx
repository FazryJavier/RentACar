"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Badge, Button, Field, Select } from "@/components/ui";
import { useAdminList } from "@/hooks/useAdminList";
import { adminAccountsApi, adminUserKeys, type AdminAccount } from "@/lib/admin-users";
import { formatDateTimeWib } from "@/lib/format";
import { ConfirmDialog } from "../crud/confirm-dialog";
import { DataTable } from "../crud/data-table";
import { FormSheet } from "../crud/form-sheet";
import { useCrudPage } from "../crud/use-crud-page";
import { useReferenceOptions } from "../fleet/use-reference-options";
import { ADMIN_FORM_ID, AdminForm } from "./admin-form";
import { AccountStatusBadge, DASH, RoleBadge } from "./labels";

const ALL = "all";

const ROLE_FILTER = [
  { value: ALL, label: "Semua peran" },
  { value: "super_admin", label: "Super Admin" },
  { value: "staff", label: "Staf" },
];

const STATUS_FILTER = [
  { value: ALL, label: "Semua status" },
  { value: "1", label: "Aktif" },
  { value: "0", label: "Nonaktif" },
];

const columns: ColumnDef<AdminAccount, unknown>[] = [
  {
    accessorKey: "name",
    header: "Nama",
    meta: { sortKey: "name", sticky: true },
    cell: ({ row }) => (
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{row.original.name}</span>
        {row.original.is_self ? <Badge tone="info">Anda</Badge> : null}
      </span>
    ),
  },
  { accessorKey: "email", header: "Email" },
  { id: "role", header: "Peran", cell: ({ row }) => <RoleBadge role={row.original.role} /> },
  { id: "branch", header: "Cabang", cell: ({ row }) => row.original.branch?.name ?? DASH },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <AccountStatusBadge active={row.original.is_active} />,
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

/** `/admin/admin` (Super Admin): admin accounts with role/status filters and a form sheet. */
export function AdminsPage() {
  const refs = useReferenceOptions({ branches: true });
  const list = useAdminList<AdminAccount>(
    adminUserKeys.admins,
    (params, signal) => adminAccountsApi.list(params, signal),
    { sort: "name" },
  );
  const crud = useCrudPage<AdminAccount>({
    listKey: adminUserKeys.admins,
    remove: adminAccountsApi.remove,
    deletedMessage: "Akun admin dihapus",
  });

  const select = (key: string, label: string, options: { value: string; label: string }[]) => (
    <Field label={label}>
      <Select
        size="sm"
        options={options}
        value={list.filters[key] ?? ALL}
        onValueChange={(value) =>
          list.setParams({ [`filter[${key}]`]: value === ALL ? null : value })
        }
      />
    </Field>
  );

  return (
    <div className="flex flex-col gap-6">
      <DataTable<AdminAccount>
        columns={columns}
        list={list}
        searchLabel="Cari nama atau email"
        filters={
          <>
            {select("role", "Peran", ROLE_FILTER)}
            {select("is_active", "Status", STATUS_FILTER)}
          </>
        }
        createLabel="Tambah admin"
        onCreate={crud.openCreate}
        rowName={(row) => row.name}
        rowActions={(row) =>
          row.is_self
            ? [{ label: "Ubah", onSelect: crud.openEdit }]
            : [
                { label: "Ubah", onSelect: crud.openEdit },
                { label: "Hapus", onSelect: crud.askDelete, danger: true },
              ]
        }
        empty={{ title: "Belum ada admin", description: "Tambahkan akun admin pertama." }}
      />
      <FormSheet
        open={crud.sheet.open}
        onOpenChange={(open) => (open ? undefined : crud.closeSheet())}
        title={crud.sheet.record ? "Ubah admin" : "Tambah admin"}
        footer={
          <>
            <Button variant="secondary" onClick={crud.closeSheet}>
              Batal
            </Button>
            <Button type="submit" form={ADMIN_FORM_ID}>
              Simpan
            </Button>
          </>
        }
      >
        {crud.sheet.open ? (
          <AdminForm
            key={crud.sheet.record?.id ?? "new"}
            record={crud.sheet.record}
            branches={refs.branches}
            onDone={crud.afterSave}
          />
        ) : null}
      </FormSheet>
      <ConfirmDialog
        open={crud.deleting !== null}
        onOpenChange={(open) => (open ? undefined : crud.cancelDelete())}
        title="Hapus akun admin ini?"
        description={
          crud.deleting
            ? `${crud.deleting.name} tidak bisa masuk lagi dan sesinya berakhir pada permintaan berikutnya.`
            : ""
        }
        loading={crud.deleteLoading}
        error={crud.deleteError}
        onConfirm={crud.confirmDelete}
      />
    </div>
  );
}
