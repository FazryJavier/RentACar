"use client";

import { useQuery } from "@tanstack/react-query";
import { adminBookingKeys, adminPaymentsApi } from "@/lib/admin-bookings";

const REFRESH_MS = 60_000;

/** Number of proofs waiting for verification, refreshed every minute; null until known. */
export function usePaymentQueueCount(enabled: boolean): number | null {
  const query = useQuery({
    queryKey: adminBookingKeys.queueCount,
    queryFn: ({ signal }) => adminPaymentsApi.queue({ page: "1", per_page: "10" }, signal),
    enabled,
    refetchInterval: REFRESH_MS,
    select: (page) => page.meta.total,
  });
  return query.data ?? null;
}
