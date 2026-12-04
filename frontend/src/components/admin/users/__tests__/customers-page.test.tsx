import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomersPage } from "@/components/admin/users/customers-page";
import { CURRENT_ADMIN_KEY } from "@/hooks/useCurrentAdmin";
import { mockApi, okPage, staffFixture } from "../../../../../tests/unit/api-mock";
import { nav } from "../../../../../tests/unit/navigation-mock";
import { renderWithProviders } from "../../../../../tests/unit/render-with-providers";
import { customerItem } from "./fixtures";

vi.mock("next/navigation", async () =>
  (await import("../../../../../tests/unit/navigation-mock")).navigationModule(),
);

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => nav.reset("/admin/pelanggan"));

function renderPage() {
  const result = renderWithProviders(<CustomersPage />);
  result.queryClient.setQueryData(CURRENT_ADMIN_KEY, staffFixture);
  return result;
}

describe("CustomersPage", () => {
  it("lists masked numbers, status and a link to the detail", async () => {
    mockApi({ "GET /admin/customers": { status: 200, body: okPage([customerItem]) } });
    renderPage();

    const link = await screen.findByRole("link", { name: "Budi Santoso" });
    expect(link).toHaveAttribute("href", "/admin/pelanggan/7");
    const row = link.closest("tr")!;
    expect(within(row).getByText("6281••••••890")).toBeInTheDocument();
    expect(within(row).getByText("••••••••9012")).toBeInTheDocument();
    expect(within(row).getByText("Aktif")).toBeInTheDocument();
  });

  it("keeps the status filter in the URL", async () => {
    mockApi({ "GET /admin/customers": { status: 200, body: okPage([customerItem]) } });
    renderPage();
    const user = userEvent.setup();
    await screen.findByRole("link", { name: "Budi Santoso" });

    screen.getByRole("combobox", { name: "Status" }).focus();
    await user.keyboard("{ArrowDown}");
    await user.click(await screen.findByRole("option", { name: "Diblokir" }));

    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/admin/pelanggan?filter%5Bstatus%5D=blocked", {
        scroll: false,
      }),
    );
  });

  it("shows the empty state", async () => {
    mockApi({ "GET /admin/customers": { status: 200, body: okPage([]) } });
    renderPage();

    expect(await screen.findByText("Belum ada pelanggan")).toBeInTheDocument();
  });
});
