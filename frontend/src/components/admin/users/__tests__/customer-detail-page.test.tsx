import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerDetailPage } from "@/components/admin/users/customer-detail-page";
import { CURRENT_ADMIN_KEY } from "@/hooks/useCurrentAdmin";
import {
  fail,
  mockApi,
  ok,
  staffFixture,
  superAdminFixture,
} from "../../../../../tests/unit/api-mock";
import { nav } from "../../../../../tests/unit/navigation-mock";
import { renderWithProviders } from "../../../../../tests/unit/render-with-providers";
import { makeCustomer } from "./fixtures";

vi.mock("next/navigation", async () =>
  (await import("../../../../../tests/unit/navigation-mock")).navigationModule(),
);

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  nav.reset("/admin/pelanggan/7");
  nav.params = { id: "7" };
});

function renderPage(admin: typeof staffFixture | typeof superAdminFixture) {
  const result = renderWithProviders(<CustomerDetailPage />);
  result.queryClient.setQueryData(CURRENT_ADMIN_KEY, admin);
  return result;
}

describe("CustomerDetailPage", () => {
  it("shows the profile and history but no change actions to Staf", async () => {
    mockApi({
      "GET /admin/me": { status: 200, body: ok(staffFixture) },
      "GET /admin/customers/7": { status: 200, body: ok(makeCustomer()) },
    });
    renderPage(staffFixture);

    expect(await screen.findByRole("heading", { name: "Budi Santoso" })).toBeInTheDocument();
    expect(screen.getByText("6281234567890")).toBeInTheDocument();
    expect(screen.getByText("••••••••9012")).toBeInTheDocument();
    const history = screen.getByRole("table", { name: /Riwayat sewa/ });
    expect(within(history).getByRole("link", { name: "RAC-261201-K7QX" })).toHaveAttribute(
      "href",
      "/admin/pemesanan/5",
    );
    for (const name of ["Ubah", "Blokir", "Aktifkan", "Hapus"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("reveals the licence number once, without caching it", async () => {
    const calls = mockApi({
      "GET /admin/me": { status: 200, body: ok(staffFixture) },
      "GET /admin/customers/7": { status: 200, body: ok(makeCustomer()) },
      "POST /admin/customers/7/reveal-license": {
        status: 200,
        body: ok({ license_number: "123456789012" }),
      },
    });
    const { queryClient } = renderPage(staffFixture);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Tampilkan" }));

    expect(await screen.findByText("123456789012")).toBeInTheDocument();
    expect(calls.filter((call) => call.key.endsWith("/reveal-license"))).toHaveLength(1);
    expect(
      JSON.stringify(
        queryClient
          .getQueryCache()
          .getAll()
          .map((q) => q.state.data),
      ),
    ).not.toContain("123456789012");
  });

  it("validates the block reason before sending", async () => {
    const calls = mockApi({
      "GET /admin/me": { status: 200, body: ok(superAdminFixture) },
      "GET /admin/customers/7": { status: 200, body: ok(makeCustomer()) },
    });
    renderPage(superAdminFixture);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Blokir" }));
    const dialog = await screen.findByRole("dialog", { name: "Blokir pelanggan?" });
    await user.type(within(dialog).getByLabelText(/Alasan/), "abc");
    await user.click(within(dialog).getByRole("button", { name: "Blokir" }));

    expect(within(dialog).getByText("Alasan wajib diisi (5–300 karakter)")).toBeInTheDocument();
    expect(calls.some((call) => call.key.endsWith("/block"))).toBe(false);
  });

  it("blocks with a reason and shows the new status", async () => {
    const calls = mockApi({
      "GET /admin/me": { status: 200, body: ok(superAdminFixture) },
      "GET /admin/customers/7": { status: 200, body: ok(makeCustomer()) },
      "POST /admin/customers/7/block": {
        status: 200,
        body: ok(makeCustomer({ is_blocked: true, blocked_reason: "Spam pemesanan" })),
      },
    });
    renderPage(superAdminFixture);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Blokir" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Alasan/), "Spam pemesanan");
    await user.click(within(dialog).getByRole("button", { name: "Blokir" }));

    expect(await screen.findByText("Akun diblokir: Spam pemesanan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aktifkan" })).toBeInTheDocument();
    expect(calls.find((call) => call.key.endsWith("/block"))?.body).toEqual({
      reason: "Spam pemesanan",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps the delete dialog open with the 409 message", async () => {
    const message =
      "Pelanggan masih punya 1 pemesanan terkonfirmasi atau berjalan sehingga akunnya belum bisa dihapus.";
    mockApi({
      "GET /admin/me": { status: 200, body: ok(superAdminFixture) },
      "GET /admin/customers/7": { status: 200, body: ok(makeCustomer()) },
      "DELETE /admin/customers/7": {
        status: 409,
        body: fail(409, message, [
          {
            field: null,
            code: "customer_has_active_bookings",
            message,
            details: { active_bookings: 1 },
          },
        ]),
      },
    });
    renderPage(superAdminFixture);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Hapus" }));
    const dialog = await screen.findByRole("dialog", { name: "Hapus pelanggan ini?" });
    await user.click(within(dialog).getByRole("button", { name: "Hapus" }));

    expect(await within(dialog).findByText(message)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("shows 'Pelanggan tidak ditemukan' for a 404", async () => {
    mockApi({
      "GET /admin/me": { status: 200, body: ok(staffFixture) },
      "GET /admin/customers/7": { status: 404, body: fail(404, "Tidak ditemukan.") },
    });
    renderPage(staffFixture);

    expect(await screen.findByText("Pelanggan tidak ditemukan")).toBeInTheDocument();
  });
});
