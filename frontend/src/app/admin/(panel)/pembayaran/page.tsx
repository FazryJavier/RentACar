import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireAdmin } from "@/components/admin/require-admin";
import { PaymentsPage } from "@/components/admin/bookings/payments-page";

export const metadata: Metadata = { title: "Pembayaran — Admin RentACar" };

export default function AdminPaymentsPage() {
  return (
    <RequireAdmin>
      <Suspense>
        <PaymentsPage />
      </Suspense>
    </RequireAdmin>
  );
}
