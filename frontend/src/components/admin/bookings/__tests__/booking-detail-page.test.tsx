import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingDetailPage } from "@/components/admin/bookings/booking-detail-page";
import { fail, mockApi, ok } from "../../../../../tests/unit/api-mock";
import { nav } from "../../../../../tests/unit/navigation-mock";
import { renderWithProviders } from "../../../../../tests/unit/render-with-providers";
import { makeAdminBooking, pendingPayment } from "./fixtures";

vi.mock("next/navigation", async () =>
  (await import("../../../../../tests/unit/navigation-mock")).navigationModule(),
);

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  nav.reset("/admin/pemesanan/5");
  nav.params = { id: "5" };
});

const ongoing = makeAdminBooking({
  status: "ongoing",
  flags: { no_show: false, overdue: true, proof_pending: false },
  odometer_start: 12_000,
  actual_pickup_at: "2026-12-05T02:10:00Z",
  payments: [
    {
      ...pendingPayment,
      status: "verified",
      reviewed_at: "2026-12-01T03:00:00Z",
      reviewed_by: { name: "Sari Staf" },
    },
  ],
  allowed_actions: ["complete", "cancel"],
});

describe("BookingDetailPage", () => {
  it("shows the data, proof, history and only the allowed actions", async () => {
    mockApi({ "GET /admin/bookings/5": { status: 200, body: ok(makeAdminBooking()) } });
    renderWithProviders(<BookingDetailPage />);

    expect(await screen.findByRole("heading", { name: "RAC-261201-K7QX" })).toBeInTheDocument();
    expect(screen.getByText("Bukti menunggu")).toBeInTheDocument();
    expect(screen.getByText("••••••••9012")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /Bukti pembayaran RAC-261201-K7QX percobaan 1/ }),
    ).toHaveAttribute("src", "/api/v1/admin/payments/31/proof");
    const actions = within(screen.getByRole("region", { name: "Tindakan" }));
    expect(actions.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Terima bukti",
      "Tolak bukti",
      "Tolak pemesanan",
    ]);
    const history = screen.getByRole("table", { name: /Riwayat status/ });
    expect(within(history).getAllByRole("row")).toHaveLength(3);
  });

  it("reveals the full license number on request", async () => {
    const calls = mockApi({
      "GET /admin/bookings/5": { status: 200, body: ok(makeAdminBooking()) },
      "POST /admin/bookings/5/reveal-license": {
        status: 200,
        body: ok({ license_number: "123456789012" }),
      },
    });
    renderWithProviders(<BookingDetailPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Tampilkan" }));

    expect(await screen.findByText("123456789012")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tampilkan" })).not.toBeInTheDocument();
    expect(
      calls.filter((call) => call.key === "POST /admin/bookings/5/reveal-license"),
    ).toHaveLength(1);
  });

  it("verifies the pending payment", async () => {
    const calls = mockApi({
      "GET /admin/bookings/5": [
        { status: 200, body: ok(makeAdminBooking()) },
        {
          status: 200,
          body: ok(makeAdminBooking({ status: "confirmed", allowed_actions: ["start", "cancel"] })),
        },
      ],
      "POST /admin/payments/31/verify": { status: 200, body: ok(null) },
    });
    renderWithProviders(<BookingDetailPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Terima bukti" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Terima" }),
    );

    expect(
      await screen.findByText("Pembayaran diterima, pemesanan dikonfirmasi"),
    ).toBeInTheDocument();
    expect(calls.some((call) => call.key === "POST /admin/payments/31/verify")).toBe(true);
    expect(await screen.findByRole("button", { name: "Tandai Berjalan" })).toBeInTheDocument();
  });

  it("requires a 5–300 character reason before rejecting", async () => {
    const calls = mockApi({
      "GET /admin/bookings/5": { status: 200, body: ok(makeAdminBooking()) },
      "POST /admin/payments/31/reject": { status: 200, body: ok(null) },
    });
    renderWithProviders(<BookingDetailPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Tolak bukti" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText(/^Alasan/), "buram");
    await user.clear(dialog.getByLabelText(/^Alasan/));
    await user.type(dialog.getByLabelText(/^Alasan/), "abc");
    await user.click(dialog.getByRole("button", { name: "Tolak bukti" }));

    expect(await dialog.findByText("Alasan wajib diisi (5–300 karakter)")).toBeInTheDocument();
    expect(calls.some((call) => call.key === "POST /admin/payments/31/reject")).toBe(false);

    await user.type(dialog.getByLabelText(/^Alasan/), " foto buram");
    await user.click(dialog.getByRole("button", { name: "Tolak bukti" }));

    await waitFor(() =>
      expect(calls.find((call) => call.key === "POST /admin/payments/31/reject")?.body).toEqual({
        reason: "abc foto buram",
      }),
    );
  });

  it("closes the dialog and reloads when another admin acted first", async () => {
    const calls = mockApi({
      "GET /admin/bookings/5": { status: 200, body: ok(makeAdminBooking()) },
      "POST /admin/payments/31/verify": {
        status: 409,
        body: fail(409, "Pembayaran sudah diproses oleh admin lain.", [
          {
            field: null,
            code: "already_processed",
            message: "Pembayaran sudah diproses oleh admin lain.",
          },
        ]),
      },
    });
    renderWithProviders(<BookingDetailPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Terima bukti" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Terima" }),
    );

    expect(
      await screen.findByText("Sudah diproses admin lain. Data dimuat ulang."),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() =>
      expect(calls.filter((call) => call.key === "GET /admin/bookings/5")).toHaveLength(2),
    );
  });

  it("checks the end odometer and links to the condition markers", async () => {
    const calls = mockApi({
      "GET /admin/bookings/5": { status: 200, body: ok(ongoing) },
      "POST /admin/bookings/5/complete": { status: 200, body: ok(ongoing) },
    });
    renderWithProviders(<BookingDetailPage />);
    const user = userEvent.setup();

    expect(await screen.findByText("Terlambat")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tandai Selesai" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("link", { name: /Tambah penanda kondisi/ })).toHaveAttribute(
      "href",
      "/admin/mobil/9?tab=model",
    );

    await user.type(dialog.getByLabelText(/^Kilometer akhir/), "11999");
    await user.type(dialog.getByLabelText(/^Catatan kondisi/), "Baret halus pintu kiri");
    await user.click(dialog.getByRole("button", { name: "Tandai Selesai" }));
    expect(
      await dialog.findByText("Kilometer akhir tidak boleh lebih kecil dari kilometer awal"),
    ).toBeInTheDocument();

    await user.clear(dialog.getByLabelText(/^Kilometer akhir/));
    await user.type(dialog.getByLabelText(/^Kilometer akhir/), "12350");
    await user.click(dialog.getByRole("button", { name: "Tandai Selesai" }));

    await waitFor(() =>
      expect(calls.find((call) => call.key === "POST /admin/bookings/5/complete")?.body).toEqual({
        odometer_end: 12350,
        condition_notes: "Baret halus pintu kiri",
      }),
    );
  });

  it("shows the server message when the start is too early", async () => {
    mockApi({
      "GET /admin/bookings/5": {
        status: 200,
        body: ok(
          makeAdminBooking({
            status: "confirmed",
            payments: [],
            allowed_actions: ["start", "cancel"],
          }),
        ),
      },
      "POST /admin/bookings/5/start": {
        status: 409,
        body: fail(409, "Belum waktunya serah terima.", [
          { field: null, code: "too_early", message: "Belum waktunya serah terima." },
        ]),
      },
    });
    renderWithProviders(<BookingDetailPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Tandai Berjalan" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText(/^Kilometer awal/), "12000");
    await user.click(dialog.getByRole("button", { name: "Tandai Berjalan" }));

    expect(await dialog.findByText("Belum waktunya serah terima.")).toBeInTheDocument();
  });

  it("returns focus to the action button after Escape", async () => {
    mockApi({ "GET /admin/bookings/5": { status: 200, body: ok(makeAdminBooking()) } });
    renderWithProviders(<BookingDetailPage />);
    const user = userEvent.setup();

    const button = await screen.findByRole("button", { name: "Tolak pemesanan" });
    await user.click(button);
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(button).toHaveFocus());
  });

  it("answers not found for a booking outside the branch", async () => {
    mockApi({ "GET /admin/bookings/5": { status: 404, body: fail(404, "Tidak ditemukan.") } });
    renderWithProviders(<BookingDetailPage />);

    expect(await screen.findByText("Pemesanan tidak ditemukan")).toBeInTheDocument();
  });
});
