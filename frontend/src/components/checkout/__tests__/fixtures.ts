import { detail, price } from "@/components/car-detail/__tests__/fixtures";
import type { MyBooking } from "@/lib/bookings";

export const BOOKING_CODE = "RAC-261201-K7QX";

/** A customer booking as the API returns it, waiting for payment unless overridden. */
export function makeBooking(overrides: Partial<MyBooking> = {}): MyBooking {
  return {
    code: BOOKING_CODE,
    status: "pending_payment",
    status_reason: null,
    created_at: "2026-12-01T01:00:00Z",
    payment_deadline: "2026-12-01T03:00:00Z",
    car: { slug: detail.slug, name: detail.name, thumbnail: null },
    branch: { slug: detail.branch.slug, name: detail.branch.name },
    pickup_at: "2026-12-03T02:00:00Z",
    return_at: "2026-12-05T02:00:00Z",
    price,
    renter: { name: "Budi Santoso", phone: "6281234567890", license_number_masked: "••••••••9012" },
    notes: null,
    payments: [],
    max_attempts: 3,
    attempts_left: 3,
    timeline: [
      {
        from_status: null,
        to_status: "pending_payment",
        actor_type: "customer",
        reason: null,
        at: "2026-12-01T01:00:00Z",
      },
    ],
    can_cancel: true,
    payment_instructions: {
      bank: "Bank Demo",
      account_number: "1234567890",
      account_holder: "RentACar Demo",
      amount: price.total_amount,
      is_simulation: true,
    },
    ...overrides,
  };
}
