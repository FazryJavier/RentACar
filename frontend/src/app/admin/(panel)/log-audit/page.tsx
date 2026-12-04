import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireAdmin } from "@/components/admin/require-admin";
import { SuperAdminOnly } from "@/components/admin/users/super-admin-only";
import { AuditLogPage } from "@/components/admin/users/audit-log-page";

export const metadata: Metadata = { title: "Log audit — Admin RentACar" };

export default function AdminAuditLogPage() {
  return (
    <RequireAdmin>
      <Suspense>
        <SuperAdminOnly>
          <AuditLogPage />
        </SuperAdminOnly>
      </Suspense>
    </RequireAdmin>
  );
}
