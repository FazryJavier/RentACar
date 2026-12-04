import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireAdmin } from "@/components/admin/require-admin";
import { CustomersPage } from "@/components/admin/users/customers-page";

export const metadata: Metadata = { title: "Pelanggan — Admin RentACar" };

export default function AdminCustomersPage() {
  return (
    <RequireAdmin>
      <Suspense>
        <CustomersPage />
      </Suspense>
    </RequireAdmin>
  );
}
