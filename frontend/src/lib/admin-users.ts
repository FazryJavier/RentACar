import { apiDelete, apiGet, apiGetPage, apiPatch, apiPost, type Page } from "@/lib/api";
import type { ListParams } from "@/lib/admin-api";
import type { BookingStatus } from "@/lib/bookings";

export type AdminCustomerListItem = {
  id: number;
  name: string;
  email: string;
  phone_masked: string;
  license_number_masked: string | null;
  is_blocked: boolean;
  bookings_count: number;
  last_login_at: string | null;
  created_at: string;
};

export type AdminCustomerBooking = {
  id: number;
  code: string;
  status: BookingStatus;
  car: { name: string; plate_number: string };
  branch: { name: string };
  pickup_at: string;
  return_at: string;
  total_amount: number;
};

export type AdminCustomer = {
  id: number;
  name: string;
  email: string;
  phone: string;
  address: string | null;
  license_number_masked: string | null;
  is_blocked: boolean;
  blocked_reason: string | null;
  last_login_at: string | null;
  created_at: string;
  version: number;
  bookings: AdminCustomerBooking[];
  bookings_total: number;
};

export type CustomerBody = {
  name: string;
  email: string;
  phone: string;
  address: string | null;
  license_number: string | null;
  version: number;
};

export type AdminRole = "super_admin" | "staff";

export type AdminAccount = {
  id: number;
  name: string;
  email: string;
  role: AdminRole;
  branch: { id: number; name: string } | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  version: number;
  is_self: boolean;
};

export type AdminAccountBody = {
  name: string;
  email: string;
  role: AdminRole;
  branch_id: number | null;
  is_active: boolean;
  password?: string;
  password_confirmation?: string;
};

export type AuditLogEntry = {
  id: number;
  action: string;
  actor: { type: "admin" | "customer" | "system"; id: number | null; name: string | null };
  subject: { type: string; id: number } | null;
  changes: Record<string, unknown> | null;
  meta: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
};

function query(params: ListParams): string {
  const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== ""));
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const adminUserKeys = {
  customers: "admin-customers",
  customer: (id: number) => ["admin-customer", id] as const,
  admins: "admin-accounts",
  adminOptions: ["admin-accounts", "options"] as const,
  auditLogs: "admin-audit-logs",
};

export const customersApi = {
  list: (params: ListParams, signal?: AbortSignal): Promise<Page<AdminCustomerListItem>> =>
    apiGetPage<AdminCustomerListItem>(`/admin/customers${query(params)}`, { signal }),
  get: (id: number, signal?: AbortSignal): Promise<AdminCustomer> =>
    apiGet<AdminCustomer>(`/admin/customers/${id}`, { signal }),
  revealLicense: (id: number): Promise<{ license_number: string | null }> =>
    apiPost(`/admin/customers/${id}/reveal-license`),
  update: (id: number, body: Partial<CustomerBody> & { version: number }): Promise<AdminCustomer> =>
    apiPatch<AdminCustomer>(`/admin/customers/${id}`, body),
  block: (id: number, reason: string): Promise<AdminCustomer> =>
    apiPost<AdminCustomer>(`/admin/customers/${id}/block`, { reason }),
  unblock: (id: number): Promise<AdminCustomer> =>
    apiPost<AdminCustomer>(`/admin/customers/${id}/unblock`),
  remove: (id: number): Promise<null> => apiDelete<null>(`/admin/customers/${id}`),
};

export const adminAccountsApi = {
  list: (params: ListParams, signal?: AbortSignal): Promise<Page<AdminAccount>> =>
    apiGetPage<AdminAccount>(`/admin/admins${query(params)}`, { signal }),
  create: (body: AdminAccountBody): Promise<AdminAccount> =>
    apiPost<AdminAccount>("/admin/admins", body),
  update: (
    id: number,
    body: Partial<AdminAccountBody> & { version: number },
  ): Promise<AdminAccount> => apiPatch<AdminAccount>(`/admin/admins/${id}`, body),
  remove: (id: number): Promise<null> => apiDelete<null>(`/admin/admins/${id}`),
};

export const auditLogsApi = {
  list: (params: ListParams, signal?: AbortSignal): Promise<Page<AuditLogEntry>> =>
    apiGetPage<AuditLogEntry>(`/admin/audit-logs${query(params)}`, { signal }),
};
