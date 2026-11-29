import { apiGet, apiPost } from "@/lib/api";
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
export type MyBooking = {
  code: string;
  status: BookingStatus;
  payment_deadline: string | null;
  car: { slug: string; name: string; thumbnail: PublicImage | null };
  branch: { slug: string; name: string };
  pickup_at: string;
  return_at: string;
  price: PublicAvailability["price"];
  renter: { name: string; phone: string; license_number_masked: string };
  notes: string | null;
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
