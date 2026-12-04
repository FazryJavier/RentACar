import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireAdmin } from "@/components/admin/require-admin";
import { CustomerDetailPage } from "@/components/admin/users/customer-detail-page";

export const metadata: Metadata = { title: "Detail pelanggan — Admin RentACar" };

export default function AdminCustomerDetailPage() {
  return (
    <RequireAdmin>
      <Suspense>
        <CustomerDetailPage />
      </Suspense>
    </RequireAdmin>
  );
}
