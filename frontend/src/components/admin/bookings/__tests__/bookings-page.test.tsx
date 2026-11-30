import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingsPage } from "@/components/admin/bookings/bookings-page";
import { CURRENT_ADMIN_KEY } from "@/hooks/useCurrentAdmin";
import type { AdminBookingListItem } from "@/lib/admin-bookings";
import { mockApi, okPage, staffFixture } from "../../../../../tests/unit/api-mock";
import { nav } from "../../../../../tests/unit/navigation-mock";
import { renderWithProviders } from "../../../../../tests/unit/render-with-providers";

vi.mock("next/navigation", async () =>
  (await import("../../../../../tests/unit/navigation-mock")).navigationModule(),
);

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => nav.reset("/admin/pemesanan"));

const item: AdminBookingListItem = {
  id: 5,
  code: "RAC-261201-K7QX",
  status: "confirmed",
  flags: { no_show: true, overdue: false, proof_pending: false },
  customer: { name: "Budi Santoso" },
  car: { id: 9, name: "Toyota Avanza 2022", plate_number: "B 1234 XYZ" },
  branch: { id: 3, name: "Jakarta Selatan" },
  pickup_at: "2026-12-05T02:00:00Z",
  return_at: "2026-12-07T02:00:00Z",
  total_amount: 1_050_000,
  created_at: "2026-12-01T01:00:00Z",
};

function renderPage() {
  const result = renderWithProviders(<BookingsPage />);
  result.queryClient.setQueryData(CURRENT_ADMIN_KEY, staffFixture);
  return result;
}

describe("BookingsPage", () => {
  it("lists bookings with status, flags and a link to the detail", async () => {
    const calls = mockApi({
      "GET /admin/bookings": { status: 200, body: okPage([item]) },
    });
    renderPage();

    const link = await screen.findByRole("link", { name: "RAC-261201-K7QX" });
    expect(link).toHaveAttribute("href", "/admin/pemesanan/5");
    const row = link.closest("tr")!;
    expect(within(row).getByText("Dikonfirmasi")).toBeInTheDocument();
    expect(within(row).getByText("Tidak datang")).toBeInTheDocument();
    expect(within(row).getByText("Rp1.050.000")).toBeInTheDocument();
    expect(calls.some((call) => call.key.startsWith("GET /admin/bookings"))).toBe(true);
    expect(screen.queryByRole("combobox", { name: "Cabang" })).not.toBeInTheDocument();
  });

  it("filters by flag through the URL", async () => {
    mockApi({ "GET /admin/bookings": { status: 200, body: okPage([item]) } });
    renderPage();
    const user = userEvent.setup();
    await screen.findByRole("link", { name: "RAC-261201-K7QX" });

    screen.getByRole("combobox", { name: "Penanda" }).focus();
    await user.keyboard("{ArrowDown}");
    await user.click(await screen.findByRole("option", { name: "Perlu tindakan" }));

    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/admin/pemesanan?filter%5Bflag%5D=needs_action", {
        scroll: false,
      }),
    );
  });

  it("shows the empty state", async () => {
    mockApi({ "GET /admin/bookings": { status: 200, body: okPage([]) } });
    renderPage();

    expect(await screen.findByText("Belum ada pemesanan")).toBeInTheDocument();
  });
});
