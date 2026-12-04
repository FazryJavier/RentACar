"use client";

import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ChevronDown, ChevronRight } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { Field, Input, Select } from "@/components/ui";
import { useAdminList } from "@/hooks/useAdminList";
import {
  adminAccountsApi,
  adminUserKeys,
  auditLogsApi,
  type AuditLogEntry,
} from "@/lib/admin-users";
import { formatDateTimeWib } from "@/lib/format";
import { DataTable } from "../crud/data-table";
import { DASH } from "./labels";

const ALL = "all";
const ACTION_PATTERN = /^[a-z_.]{1,60}$/;

const ACTOR_LABEL: Record<AuditLogEntry["actor"]["type"], string> = {
  admin: "Admin",
  customer: "Pelanggan",
  system: "Sistem",
};

const SUBJECT_LABEL: Record<string, string> = {
  customer: "Pelanggan",
  admin: "Admin",
  booking: "Pemesanan",
  payment: "Pembayaran",
  car: "Mobil",
  car_photo: "Foto mobil",
  car_model3d: "Model 3D",
  car_condition: "Penanda kondisi",
  car_condition_photo: "Foto kondisi",
  car_inspection: "Inspeksi",
  brand: "Merek",
  category: "Kategori",
  branch: "Cabang",
};

function text(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return DASH;
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function actorName(entry: AuditLogEntry): string {
  if (entry.actor.type === "system") {
    return "Sistem";
  }
  return `${entry.actor.name ?? `#${entry.actor.id ?? "?"}`} (${ACTOR_LABEL[entry.actor.type]})`;
}

/** Changed fields as `field: lama → baru`, then the meta values. */
export function AuditDetails({ entry }: { entry: AuditLogEntry }) {
  const changes = Object.entries(entry.changes ?? {});
  const meta = Object.entries(entry.meta ?? {});
  if (changes.length === 0 && meta.length === 0) {
    return <p className="text-text-muted">Tidak ada rincian perubahan.</p>;
  }
  return (
    <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[max-content_1fr]">
      {changes.map(([field, value]) => {
        const pair = Array.isArray(value) && value.length === 2 ? value : null;
        return (
          <div key={`c-${field}`} className="contents">
            <dt className="text-text-muted font-mono">{field}</dt>
            <dd className="text-text break-all">
              {pair ? `${text(pair[0])} → ${text(pair[1])}` : text(value)}
            </dd>
          </div>
        );
      })}
      {meta.map(([field, value]) => (
        <div key={`m-${field}`} className="contents">
          <dt className="text-text-muted font-mono">{field} (meta)</dt>
          <dd className="text-text break-all">{text(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

type Expansion = { open: ReadonlySet<number>; toggle: (id: number) => void };

const ExpansionContext = createContext<Expansion>({ open: new Set(), toggle: () => undefined });

/** Row toggle; a stable component so the button keeps focus when the row expands. */
function ExpandToggle({ entry }: { entry: AuditLogEntry }) {
  const { open, toggle } = useContext(ExpansionContext);
  const expanded = open.has(entry.id);
  const Icon = expanded ? ChevronDown : ChevronRight;
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-label={`Rincian ${entry.action}`}
      onClick={() => toggle(entry.id)}
      className="text-text-muted hover:bg-surface-muted focus-visible:focus-ring inline-flex size-10 items-center justify-center rounded-full"
    >
      <Icon aria-hidden="true" strokeWidth={1.75} className="size-5" />
    </button>
  );
}

const columns: ColumnDef<AuditLogEntry, unknown>[] = [
  {
    id: "expand",
    header: () => <span className="sr-only">Rincian</span>,
    cell: ({ row }) => <ExpandToggle entry={row.original} />,
  },
  {
    id: "time",
    header: "Waktu",
    cell: ({ row }) => (
      <span className="tabular whitespace-nowrap">
        {formatDateTimeWib(row.original.created_at)}
      </span>
    ),
  },
  {
    id: "action",
    header: "Aksi",
    cell: ({ row }) => <span className="font-mono">{row.original.action}</span>,
  },
  { id: "actor", header: "Pelaku", cell: ({ row }) => actorName(row.original) },
  {
    id: "subject",
    header: "Subjek",
    cell: ({ row }) =>
      row.original.subject
        ? `${SUBJECT_LABEL[row.original.subject.type] ?? row.original.subject.type} #${row.original.subject.id}`
        : DASH,
  },
  {
    id: "ip",
    header: "IP",
    cell: ({ row }) => <span className="tabular">{row.original.ip_address ?? DASH}</span>,
  },
];

/** `/admin/log-audit` (Super Admin): read-only audit log with filters and expandable rows. */
export function AuditLogPage() {
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const list = useAdminList<AuditLogEntry>(
    adminUserKeys.auditLogs,
    (params, signal) => auditLogsApi.list(params, signal),
    { sort: "-created_at" },
  );
  const admins = useQuery({
    queryKey: adminUserKeys.adminOptions,
    queryFn: ({ signal }) => adminAccountsApi.list({ per_page: "100", sort: "name" }, signal),
    staleTime: 60_000,
  });
  const [actionDraft, setActionDraft] = useState<string | null>(null);
  const action = actionDraft ?? list.filters.action ?? "";
  const actionInvalid = action !== "" && !ACTION_PATTERN.test(action.trim());

  function toggle(id: number) {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  const adminOptions = [
    { value: ALL, label: "Semua admin" },
    ...(admins.data?.data ?? []).map((admin) => ({ value: String(admin.id), label: admin.name })),
  ];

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
    <ExpansionContext.Provider value={{ open, toggle }}>
      <DataTable<AuditLogEntry>
        columns={columns}
        list={list}
        searchLabel="Cari"
        searchable={false}
        filters={
          <>
            <Field
              label="Awalan aksi"
              error={actionInvalid ? "Huruf kecil, titik, dan garis bawah saja" : undefined}
            >
              <Input
                size="sm"
                placeholder="mis. admin.customer"
                value={action}
                onChange={(event) => setActionDraft(event.target.value)}
                onBlur={() => {
                  const next = action.trim();
                  if (next === "" || ACTION_PATTERN.test(next)) {
                    list.setParams({ "filter[action]": next || null });
                    setActionDraft(null);
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.currentTarget.blur();
                  }
                }}
              />
            </Field>
            <Field label="Admin">
              <Select
                size="sm"
                options={adminOptions}
                value={list.filters.admin_id ?? ALL}
                onValueChange={(value) =>
                  list.setParams({ "filter[admin_id]": value === ALL ? null : value })
                }
              />
            </Field>
            {date("from", "Dari tanggal")}
            {date("to", "Sampai tanggal")}
          </>
        }
        rowName={(row) => row.action}
        renderExpanded={(row) => (open.has(row.id) ? <AuditDetails entry={row} /> : null)}
        empty={{
          title: "Belum ada catatan",
          description: "Tidak ada aktivitas yang cocok dengan filter ini.",
        }}
      />
    </ExpansionContext.Provider>
  );
}
