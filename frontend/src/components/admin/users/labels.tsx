import { Badge } from "@/components/ui";
import type { AdminRole } from "@/lib/admin-users";

export const ROLE_BADGE: Record<AdminRole, { label: string; tone: "accent" | "neutral" }> = {
  super_admin: { label: "Super Admin", tone: "accent" },
  staff: { label: "Staf", tone: "neutral" },
};

export function CustomerStatusBadge({ blocked }: { blocked: boolean }) {
  return blocked ? <Badge tone="danger">Diblokir</Badge> : <Badge tone="success">Aktif</Badge>;
}

export function AccountStatusBadge({ active }: { active: boolean }) {
  return active ? <Badge tone="success">Aktif</Badge> : <Badge tone="danger">Nonaktif</Badge>;
}

export function RoleBadge({ role }: { role: AdminRole }) {
  return <Badge tone={ROLE_BADGE[role].tone}>{ROLE_BADGE[role].label}</Badge>;
}

/** "—" for a missing value (never signed in, no licence). */
export const DASH = "—";
