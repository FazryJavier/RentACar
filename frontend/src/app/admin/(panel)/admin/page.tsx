import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireAdmin } from "@/components/admin/require-admin";
import { SuperAdminOnly } from "@/components/admin/users/super-admin-only";
import { AdminsPage } from "@/components/admin/users/admins-page";

export const metadata: Metadata = { title: "Akun admin — Admin RentACar" };

export default function AdminAccountsPage() {
  return (
    <RequireAdmin>
      <Suspense>
        <SuperAdminOnly>
          <AdminsPage />
        </SuperAdminOnly>
      </Suspense>
    </RequireAdmin>
  );
}
