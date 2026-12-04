import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuditLogPage } from "@/components/admin/users/audit-log-page";
import { CURRENT_ADMIN_KEY } from "@/hooks/useCurrentAdmin";
import { mockApi, ok, okPage, superAdminFixture } from "../../../../../tests/unit/api-mock";
import { nav } from "../../../../../tests/unit/navigation-mock";
import { renderWithProviders } from "../../../../../tests/unit/render-with-providers";
import { auditEntry, makeAccount } from "./fixtures";

vi.mock("next/navigation", async () =>
  (await import("../../../../../tests/unit/navigation-mock")).navigationModule(),
);

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => nav.reset("/admin/log-audit"));

const ROUTES = {
  "GET /admin/me": { status: 200, body: ok(superAdminFixture) },
  "GET /admin/audit-logs": { status: 200, body: okPage([auditEntry]) },
  "GET /admin/admins?per_page=100&sort=name": {
    status: 200,
    body: okPage([makeAccount({ id: 1, name: "Rina", role: "super_admin", branch: null })]),
  },
};

function renderPage() {
  const result = renderWithProviders(<AuditLogPage />);
  result.queryClient.setQueryData(CURRENT_ADMIN_KEY, superAdminFixture);
  return result;
}

describe("AuditLogPage", () => {
  it("lists entries read-only and expands a row with the keyboard", async () => {
    mockApi(ROUTES);
    renderPage();
    const user = userEvent.setup();

    const toggle = await screen.findByRole("button", { name: "Rincian admin.customer.updated" });
    const row = toggle.closest("tr")!;
    expect(within(row).getByText("Rina (Admin)")).toBeInTheDocument();
    expect(within(row).getByText("Pelanggan #7")).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: /Tambah/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();

    toggle.focus();
    await user.keyboard("{Enter}");

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveFocus();
    expect(screen.getByText("6281234567890 → 6281200001111")).toBeInTheDocument();
    expect(screen.getByText("• → •")).toBeInTheDocument();

    await user.keyboard("{Enter}");
    expect(screen.queryByText("6281234567890 → 6281200001111")).not.toBeInTheDocument();
  });

  it("filters by admin and action prefix through the URL", async () => {
    mockApi(ROUTES);
    renderPage();
    const user = userEvent.setup();
    await screen.findByRole("button", { name: "Rincian admin.customer.updated" });

    screen.getByRole("combobox", { name: "Admin" }).focus();
    await user.keyboard("{ArrowDown}");
    await user.click(await screen.findByRole("option", { name: "Rina" }));
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/admin/log-audit?filter%5Badmin_id%5D=1", {
        scroll: false,
      }),
    );

    const action = screen.getByLabelText(/Awalan aksi/);
    await user.type(action, "admin.customer{Enter}");
    await waitFor(() =>
      expect(nav.replace).toHaveBeenLastCalledWith(
        expect.stringContaining("filter%5Baction%5D=admin.customer"),
        { scroll: false },
      ),
    );
  });

  it("does not send an invalid action prefix", async () => {
    mockApi(ROUTES);
    renderPage();
    const user = userEvent.setup();
    await screen.findByRole("button", { name: "Rincian admin.customer.updated" });

    await user.type(screen.getByLabelText(/Awalan aksi/), "admin%{Enter}");

    expect(screen.getByText("Huruf kecil, titik, dan garis bawah saja")).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
