"use client";

import { ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui";
import { useCurrentAdmin } from "@/hooks/useCurrentAdmin";

/** Renders Super Admin pages only for Super Admins; Staf who open the URL see why (the API also refuses). */
export function SuperAdminOnly({ children }: { children: ReactNode }) {
  const me = useCurrentAdmin();
  if (me.status === "signed-in" && me.admin.role !== "super_admin") {
    return (
      <div className="bg-surface rounded-lg shadow-sm">
        <EmptyState
          icon={ShieldCheck}
          title="Khusus Super Admin"
          description="Halaman ini hanya bisa dibuka oleh Super Admin."
        />
      </div>
    );
  }
  return <>{children}</>;
}
