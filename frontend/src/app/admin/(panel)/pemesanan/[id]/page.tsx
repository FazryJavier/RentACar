import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireAdmin } from "@/components/admin/require-admin";
import { BookingDetailPage } from "@/components/admin/bookings/booking-detail-page";

export const metadata: Metadata = { title: "Detail pemesanan — Admin RentACar" };

export default function AdminBookingDetailPage() {
  return (
    <RequireAdmin>
      <Suspense>
        <BookingDetailPage />
      </Suspense>
    </RequireAdmin>
  );
}
