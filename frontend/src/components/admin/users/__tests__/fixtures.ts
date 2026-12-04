import type {
  AdminAccount,
  AdminCustomer,
  AdminCustomerListItem,
  AuditLogEntry,
} from "@/lib/admin-users";

export const customerItem: AdminCustomerListItem = {
  id: 7,
  name: "Budi Santoso",
  email: "budi@example.test",
  phone_masked: "6281••••••890",
  license_number_masked: "••••••••9012",
  is_blocked: false,
  bookings_count: 2,
  last_login_at: "2026-12-01T03:00:00Z",
  created_at: "2026-11-01T03:00:00Z",
};

export function makeCustomer(overrides: Partial<AdminCustomer> = {}): AdminCustomer {
  return {
    id: 7,
    name: "Budi Santoso",
    email: "budi@example.test",
    phone: "6281234567890",
    address: "Jl. Merdeka 1",
    license_number_masked: "••••••••9012",
    is_blocked: false,
    blocked_reason: null,
    last_login_at: "2026-12-01T03:00:00Z",
    created_at: "2026-11-01T03:00:00Z",
    version: 3,
    bookings: [
      {
        id: 5,
        code: "RAC-261201-K7QX",
        status: "ongoing",
        car: { name: "Toyota Avanza 2022", plate_number: "B 1234 XYZ" },
        branch: { name: "Jakarta Selatan" },
        pickup_at: "2026-12-05T02:00:00Z",
        return_at: "2026-12-07T02:00:00Z",
        total_amount: 1_050_000,
      },
    ],
    bookings_total: 1,
    ...overrides,
  };
}

export function makeAccount(overrides: Partial<AdminAccount> = {}): AdminAccount {
  return {
    id: 2,
    name: "Sari",
    email: "sari@example.test",
    role: "staff",
    branch: { id: 3, name: "Jakarta Selatan" },
    is_active: true,
    last_login_at: null,
    created_at: "2026-11-01T03:00:00Z",
    version: 1,
    is_self: false,
    ...overrides,
  };
}

export const auditEntry: AuditLogEntry = {
  id: 11,
  action: "admin.customer.updated",
  actor: { type: "admin", id: 1, name: "Rina" },
  subject: { type: "customer", id: 7 },
  changes: { phone: ["6281234567890", "6281200001111"], license_number: ["•", "•"] },
  meta: null,
  ip_address: "203.0.113.10",
  created_at: "2026-12-02T03:00:00Z",
};
