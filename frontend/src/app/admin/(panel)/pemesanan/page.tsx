import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireAdmin } from "@/components/admin/require-admin";
import { BookingsPage } from "@/components/admin/bookings/bookings-page";

export const metadata: Metadata = { title: "Pemesanan — Admin RentACar" };

export default function AdminBookingsPage() {
  return (
    <RequireAdmin>
      <Suspense>
        <BookingsPage />
      </Suspense>
    </RequireAdmin>
  );
}
