import { price } from "@/components/car-detail/__tests__/fixtures";
import type { AdminBooking, AdminPayment, PaymentQueueItem } from "@/lib/admin-bookings";

export const pendingPayment: AdminPayment = {
  id: 31,
  attempt_no: 1,
  status: "pending",
  amount: 1_050_000,
  proof_mime: "image/jpeg",
  uploaded_at: "2026-12-01T02:00:00Z",
  reviewed_at: null,
  reviewed_by: null,
  reject_reason: null,
};

/** An admin booking waiting for proof verification unless overridden. */
export function makeAdminBooking(overrides: Partial<AdminBooking> = {}): AdminBooking {
  return {
    id: 5,
    code: "RAC-261201-K7QX",
    status: "pending_verification",
    status_reason: null,
    version: 2,
    flags: { no_show: false, overdue: false, proof_pending: true },
    customer: { id: 7, name: "Budi Santoso", email: "budi@example.test", phone: "6281234567890" },
    renter: { name: "Budi Santoso", phone: "6281234567890", license_number_masked: "••••••••9012" },
    car: {
      id: 9,
      slug: "toyota-avanza-2022",
      name: "Toyota Avanza 2022",
      plate_number: "B 1234 XYZ",
    },
    branch: { id: 3, name: "Jakarta Selatan" },
    pickup_at: "2026-12-05T02:00:00Z",
    return_at: "2026-12-07T02:00:00Z",
    actual_pickup_at: null,
    actual_return_at: null,
    odometer_start: null,
    odometer_end: null,
    return_condition_notes: null,
    notes: null,
    total_amount: 1_050_000,
    price,
    payment_deadline: null,
    payment_attempts: 1,
    payments: [pendingPayment],
    timeline: [
      {
        from_status: null,
        to_status: "pending_payment",
        actor_type: "customer",
        actor_name: "Budi Santoso",
        reason: null,
        at: "2026-12-01T01:00:00Z",
      },
      {
        from_status: "pending_payment",
        to_status: "pending_verification",
        actor_type: "customer",
        actor_name: "Budi Santoso",
        reason: null,
        at: "2026-12-01T02:00:00Z",
      },
    ],
    allowed_actions: ["verify_payment", "reject_payment", "reject"],
    created_at: "2026-12-01T01:00:00Z",
    ...overrides,
  };
}

export const queueItem: PaymentQueueItem = {
  id: 31,
  attempt_no: 1,
  amount: 1_050_000,
  proof_mime: "image/jpeg",
  uploaded_at: "2026-12-01T02:00:00Z",
  booking: {
    id: 5,
    code: "RAC-261201-K7QX",
    total_amount: 1_050_000,
    pickup_at: "2026-12-05T02:00:00Z",
  },
  customer: { name: "Budi Santoso" },
  car: { name: "Toyota Avanza 2022", plate_number: "B 1234 XYZ" },
};
