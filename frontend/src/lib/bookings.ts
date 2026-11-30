import { apiGet, apiGetPage, apiPost, apiUpload, type Page } from "@/lib/api";
import type { PublicAvailability, PublicImage } from "@/lib/public-api";

export type BookingStatus =
  | "pending_payment"
  | "pending_verification"
  | "confirmed"
  | "ongoing"
  | "completed"
  | "cancelled"
  | "rejected"
  | "expired";

/** A booking as its owner sees it (`BookingResource`). */
export type PaymentAttempt = {
  attempt_no: number;
  status: "pending" | "verified" | "rejected";
  uploaded_at: string;
  reviewed_at: string | null;
  reject_reason: string | null;
  proof_mime: "image/jpeg" | "image/png" | "application/pdf";
};

export type TimelineEntry = {
  from_status: BookingStatus | null;
  to_status: BookingStatus;
  actor_type: "customer" | "admin" | "system";
  reason: string | null;
  at: string;
};

export type MyBooking = {
  code: string;
  status: BookingStatus;
  status_reason: string | null;
  created_at: string;
  timeline: TimelineEntry[];
  can_cancel: boolean;
  payment_deadline: string | null;
  car: { slug: string; name: string; thumbnail: PublicImage | null };
  branch: { slug: string; name: string };
  pickup_at: string;
  return_at: string;
  price: PublicAvailability["price"];
  renter: { name: string; phone: string; license_number_masked: string };
  notes: string | null;
  payments: PaymentAttempt[];
  max_attempts: number;
  attempts_left: number;
  payment_instructions: {
    bank: string;
    account_number: string;
    account_holder: string;
    amount: number;
    is_simulation: true;
  } | null;
};

export type CreateBookingInput = {
  car: string;
  branch: string;
  pickup_at: string;
  return_at: string;
  renter_name: string;
  renter_phone: string;
  renter_license_number: string;
  notes: string;
  terms_accepted: boolean;
  price_token: string;
};

export const bookingKeys = {
  mine: (code: string) => ["my-booking", code] as const,
};

/** POST `/me/bookings` with the attempt's idempotency key. */
export function createBooking(input: CreateBookingInput, key: string): Promise<MyBooking> {
  return apiPost<MyBooking>("/me/bookings", input, { headers: { "Idempotency-Key": key } });
}

export function fetchMyBooking(code: string, signal?: AbortSignal): Promise<MyBooking> {
  return apiGet<MyBooking>(`/me/bookings/${encodeURIComponent(code)}`, { signal });
}

export type ProofUploadResult = {
  attempt_no: number;
  status: "pending";
  uploaded_at: string;
  booking: { code: string; status: BookingStatus };
};

/** JPG, PNG or PDF up to 2 MB (the server checks the content again). */
export const PROOF_TYPES = ["image/jpeg", "image/png", "application/pdf"] as const;
export const PROOF_MAX_BYTES = 2 * 1024 * 1024;

export function uploadProof(code: string, file: File): Promise<ProofUploadResult> {
  const form = new FormData();
  form.append("proof", file);
  return apiUpload<ProofUploadResult>(`/me/bookings/${encodeURIComponent(code)}/payments`, form);
}

/** Same-origin download URL of a proof (the session cookie authorises it). */
export function proofUrl(code: string, attempt: number): string {
  return `/api/v1/me/bookings/${encodeURIComponent(code)}/payments/${attempt}/proof`;
}

/** One booking in the customer's list. */
export type BookingSummary = {
  code: string;
  status: BookingStatus;
  car: { slug: string; name: string; thumbnail: PublicImage | null };
  branch: { slug: string; name: string };
  pickup_at: string;
  return_at: string;
  total_amount: number;
  payment_deadline: string | null;
  created_at: string;
};

export const BOOKING_GROUPS = ["active", "history", "cancelled"] as const;
export type BookingGroup = (typeof BOOKING_GROUPS)[number];

export const myBookingsKey = (group: BookingGroup, page: number) =>
  ["my-bookings", group, page] as const;

export function fetchMyBookings(
  group: BookingGroup,
  page: number,
  signal?: AbortSignal,
): Promise<Page<BookingSummary>> {
  return apiGetPage<BookingSummary>(
    `/me/bookings?filter[group]=${group}&page=${page}&per_page=12`,
    { signal },
  );
}

export function cancelBooking(code: string, reason: string): Promise<MyBooking> {
  return apiPost<MyBooking>(`/me/bookings/${encodeURIComponent(code)}/cancel`, {
    reason: reason.trim() === "" ? null : reason.trim(),
  });
}
