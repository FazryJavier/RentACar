import type { AdminAction, BookingFlags } from "@/lib/admin-bookings";

export const FLAG_LABEL: Record<keyof BookingFlags, string> = {
  no_show: "Tidak datang",
  overdue: "Terlambat",
  proof_pending: "Bukti menunggu",
};

export const ACTION_LABEL: Record<AdminAction, string> = {
  verify_payment: "Terima bukti",
  reject_payment: "Tolak bukti",
  start: "Tandai Berjalan",
  complete: "Tandai Selesai",
  cancel: "Batalkan",
  reject: "Tolak pemesanan",
};

export const REASON_MESSAGE = "Alasan wajib diisi (5–300 karakter)";

export function validReason(value: string): boolean {
  const length = value.trim().length;
  return length >= 5 && length <= 300;
}
