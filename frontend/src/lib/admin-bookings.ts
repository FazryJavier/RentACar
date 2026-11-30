import { apiGet, apiGetPage, apiPost, type Page } from "@/lib/api";
import type { ListParams } from "@/lib/admin-api";
import type { BookingStatus } from "@/lib/bookings";
import type { PublicAvailability } from "@/lib/public-api";

export type BookingFlags = { no_show: boolean; overdue: boolean; proof_pending: boolean };

export type AdminBookingListItem = {
  id: number;
  code: string;
  status: BookingStatus;
  flags: BookingFlags;
  customer: { name: string };
  car: { id: number; name: string; plate_number: string };
  branch: { id: number; name: string };
  pickup_at: string;
  return_at: string;
  total_amount: number;
  created_at: string;
};

export type AdminPayment = {
  id: number;
  attempt_no: number;
  status: "pending" | "verified" | "rejected";
  amount: number;
  proof_mime: "image/jpeg" | "image/png" | "application/pdf";
  uploaded_at: string;
  reviewed_at: string | null;
  reviewed_by: { name: string } | null;
  reject_reason: string | null;
};

export type AdminAction =
  "verify_payment" | "reject_payment" | "start" | "complete" | "cancel" | "reject";

export type AdminBooking = Omit<AdminBookingListItem, "customer" | "car"> & {
  status_reason: string | null;
  version: number;
  customer: { id: number; name: string; email: string; phone: string };
  renter: { name: string; phone: string; license_number_masked: string };
  car: { id: number; slug: string; name: string; plate_number: string };
  actual_pickup_at: string | null;
  actual_return_at: string | null;
  odometer_start: number | null;
  odometer_end: number | null;
  return_condition_notes: string | null;
  notes: string | null;
  price: PublicAvailability["price"];
  payment_deadline: string | null;
  payment_attempts: number;
  payments: AdminPayment[];
  timeline: {
    from_status: BookingStatus | null;
    to_status: BookingStatus;
    actor_type: "customer" | "admin" | "system";
    actor_name: string | null;
    reason: string | null;
    at: string;
  }[];
  allowed_actions: AdminAction[];
};

export type PaymentQueueItem = {
  id: number;
  attempt_no: number;
  amount: number;
  proof_mime: AdminPayment["proof_mime"];
  uploaded_at: string;
  booking: { id: number; code: string; total_amount: number; pickup_at: string };
  customer: { name: string };
  car: { name: string; plate_number: string };
};

function query(params: ListParams): string {
  const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== ""));
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const adminBookingKeys = {
  list: "admin-bookings",
  detail: (id: number) => ["admin-booking", id] as const,
  queue: "admin-payment-queue",
  queueCount: ["admin-payment-queue-count"] as const,
};

export const adminBookingsApi = {
  list: (params: ListParams, signal?: AbortSignal): Promise<Page<AdminBookingListItem>> =>
    apiGetPage<AdminBookingListItem>(`/admin/bookings${query(params)}`, { signal }),
  get: (id: number, signal?: AbortSignal): Promise<AdminBooking> =>
    apiGet<AdminBooking>(`/admin/bookings/${id}`, { signal }),
  revealLicense: (id: number): Promise<{ license_number: string }> =>
    apiPost(`/admin/bookings/${id}/reveal-license`),
  start: (id: number, odometerStart: number): Promise<AdminBooking> =>
    apiPost(`/admin/bookings/${id}/start`, { odometer_start: odometerStart }),
  complete: (id: number, odometerEnd: number, conditionNotes: string): Promise<AdminBooking> =>
    apiPost(`/admin/bookings/${id}/complete`, {
      odometer_end: odometerEnd,
      condition_notes: conditionNotes,
    }),
  cancel: (id: number, reason: string): Promise<AdminBooking> =>
    apiPost(`/admin/bookings/${id}/cancel`, { reason }),
  reject: (id: number, reason: string): Promise<AdminBooking> =>
    apiPost(`/admin/bookings/${id}/reject`, { reason }),
};

export const adminPaymentsApi = {
  queue: (params: ListParams, signal?: AbortSignal): Promise<Page<PaymentQueueItem>> =>
    apiGetPage<PaymentQueueItem>(`/admin/payments${query(params)}`, { signal }),
  verify: (id: number): Promise<unknown> => apiPost(`/admin/payments/${id}/verify`),
  reject: (id: number, reason: string): Promise<unknown> =>
    apiPost(`/admin/payments/${id}/reject`, { reason }),
};

/** Same-origin URL of a proof (inline for images, download for PDFs). */
export function adminProofUrl(paymentId: number): string {
  return `/api/v1/admin/payments/${paymentId}/proof`;
}

/** Messages for the conflicts an admin can hit when someone else acted first. */
export const ALREADY_PROCESSED_MESSAGE = "Sudah diproses admin lain. Data dimuat ulang.";
export const ACTION_CONFLICT_CODES = ["already_processed", "invalid_status_transition"];
