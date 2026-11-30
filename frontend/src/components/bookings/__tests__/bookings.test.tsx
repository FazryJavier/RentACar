import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingDetailPage } from "@/components/bookings/booking-detail-page";
import { MyBookingsPage } from "@/components/bookings/my-bookings-page";
import { timelineSteps } from "@/components/bookings/status-timeline";
import { BOOKING_CODE, makeBooking } from "@/components/checkout/__tests__/fixtures";
import type { BookingSummary, MyBooking } from "@/lib/bookings";
import { fail, ok, okPage } from "../../../../tests/unit/api-mock";
import { nav } from "../../../../tests/unit/navigation-mock";
import { renderWithProviders } from "../../../../tests/unit/render-with-providers";

vi.mock("next/navigation", async () =>
  (await import("../../../../tests/unit/navigation-mock")).navigationModule(),
);

const summary: BookingSummary = {
  code: BOOKING_CODE,
  status: "pending_verification",
  car: { slug: "toyota-fortuner-2026", name: "Toyota Fortuner 2026", thumbnail: null },
  branch: { slug: "jakarta-selatan", name: "Jakarta Selatan" },
  pickup_at: "2026-12-03T02:00:00Z",
  return_at: "2026-12-05T02:00:00Z",
  total_amount: 2_400_000,
  payment_deadline: null,
  created_at: "2026-12-01T01:00:00Z",
};

type Reply = { status: number; body: unknown };
type Call = { method: string; path: string; body?: unknown };

function mockApi(routes: { list?: (path: string) => Reply; detail?: Reply[]; cancel?: Reply }) {
  const calls: Call[] = [];
  const details = [...(routes.detail ?? [])];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url === "/sanctum/csrf-cookie") {
        document.cookie = "XSRF-TOKEN=test; path=/";
        return new Response(null, { status: 204 });
      }
      const method = init.method ?? "GET";
      const path = decodeURIComponent(url.replace("/api/v1", ""));
      calls.push({
        method,
        path,
        body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
      });
      const reply = ({ status, body }: Reply) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });
      if (method === "POST" && path.endsWith("/cancel")) {
        return reply(
          routes.cancel ?? { status: 200, body: ok(makeBooking({ status: "cancelled" })) },
        );
      }
      if (path.startsWith("/me/bookings?")) {
        return reply(routes.list?.(path) ?? { status: 200, body: okPage([]) });
      }
      if (path.startsWith("/me/bookings/")) {
        const next = details.length > 1 ? details.shift()! : details[0];
        return reply(next ?? { status: 404, body: fail(404, "x") });
      }
      return reply({ status: 404, body: fail(404, "x") });
    }),
  );
  return calls;
}

beforeEach(() => nav.reset("/pemesanan", ""));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("My Bookings list", () => {
  it("shows the active tab with booking cards linking to the detail page", async () => {
    const calls = mockApi({
      list: () => ({ status: 200, body: okPage([summary], { per_page: 12 }) }),
    });
    renderWithProviders(<MyBookingsPage />);

    const list = await screen.findByRole("list", { name: "Pemesanan aktif" });
    const card = within(list).getByRole("link", { name: /Toyota Fortuner 2026/ });
    expect(card).toHaveAttribute("href", `/pemesanan/${BOOKING_CODE}`);
    expect(within(card).getByText("Menunggu verifikasi")).toBeInTheDocument();
    expect(within(card).getByText("Rp2.400.000")).toBeInTheDocument();
    expect(calls[0].path).toBe("/me/bookings?filter[group]=active&page=1&per_page=12");
    expect(screen.getByRole("tab", { name: "Aktif" })).toHaveAttribute("aria-selected", "true");
  });

  it("switches tab through the URL", async () => {
    mockApi({});
    const user = userEvent.setup();
    renderWithProviders(<MyBookingsPage />);
    await screen.findByText("Belum ada pemesanan aktif.");

    await user.click(screen.getByRole("tab", { name: "Riwayat" }));

    expect(nav.replace).toHaveBeenCalledWith("/pemesanan?tab=history", { scroll: false });
  });

  it("reads the tab and page from the URL and shows an empty state", async () => {
    nav.reset("/pemesanan", "tab=cancelled&page=2");
    const calls = mockApi({});
    renderWithProviders(<MyBookingsPage />);

    expect(await screen.findByText("Belum ada pemesanan yang dibatalkan.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lihat Armada" })).toHaveAttribute("href", "/armada");
    expect(calls[0].path).toContain("filter[group]=cancelled&page=2");
  });

  it("offers a retry when loading fails", async () => {
    mockApi({ list: () => ({ status: 500, body: fail(500, "Terjadi kesalahan pada server.") }) });
    renderWithProviders(<MyBookingsPage />);

    expect(
      await screen.findByText("Daftar pemesanan gagal dimuat", {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Coba lagi" })).toBeInTheDocument();
  });
});

describe("status timeline", () => {
  it("marks past steps done, the latest current and the rest of the happy path upcoming", () => {
    const steps = timelineSteps(
      makeBooking({
        status: "pending_verification",
        timeline: [
          {
            from_status: null,
            to_status: "pending_payment",
            actor_type: "customer",
            reason: null,
            at: "2026-12-01T01:00:00Z",
          },
          {
            from_status: "pending_payment",
            to_status: "pending_verification",
            actor_type: "customer",
            reason: null,
            at: "2026-12-01T01:10:00Z",
          },
        ],
      }),
    );

    expect(steps.map((step) => [step.status, step.state])).toEqual([
      ["pending_payment", "done"],
      ["pending_verification", "current"],
      ["confirmed", "upcoming"],
      ["ongoing", "upcoming"],
      ["completed", "upcoming"],
    ]);
  });

  it("stops at a final status", () => {
    const steps = timelineSteps(
      makeBooking({
        status: "cancelled",
        timeline: [
          {
            from_status: null,
            to_status: "pending_payment",
            actor_type: "customer",
            reason: null,
            at: "2026-12-01T01:00:00Z",
          },
          {
            from_status: "pending_payment",
            to_status: "cancelled",
            actor_type: "customer",
            reason: "Ganti jadwal",
            at: "2026-12-01T02:00:00Z",
          },
        ],
      }),
    );
    expect(steps.map((step) => step.status)).toEqual(["pending_payment", "cancelled"]);
    expect(steps.at(-1)?.state).toBe("current");
  });
});

describe("booking detail", () => {
  it("shows the timeline, details and both actions while waiting for payment", async () => {
    mockApi({ detail: [{ status: 200, body: ok(makeBooking()) }] });
    renderWithProviders(<BookingDetailPage code={BOOKING_CODE} />);

    expect(
      await screen.findByRole("heading", { level: 1, name: BOOKING_CODE }),
    ).toBeInTheDocument();
    const timeline = screen.getByRole("list", { name: "Riwayat status pemesanan" });
    expect(within(timeline).getAllByRole("listitem")[0]).toHaveAttribute("aria-current", "step");
    expect(screen.getByText(/SIM ••••••••9012/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Bayar / Unggah bukti" })).toHaveAttribute(
      "href",
      `/pemesanan/${BOOKING_CODE}/bayar`,
    );
    expect(screen.getByRole("button", { name: "Batalkan" })).toBeInTheDocument();
  });

  it("hides the actions and explains how to cancel once confirmed", async () => {
    mockApi({
      detail: [
        {
          status: 200,
          body: ok(
            makeBooking({ status: "confirmed", can_cancel: false, payment_instructions: null }),
          ),
        },
      ],
    });
    renderWithProviders(<BookingDetailPage code={BOOKING_CODE} />);

    expect(await screen.findByText(/hanya bisa dibatalkan oleh admin cabang/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Batalkan" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Bayar / Unggah bukti" })).not.toBeInTheDocument();
  });

  it("lists payment proofs with downloads and rejection reasons", async () => {
    mockApi({
      detail: [
        {
          status: 200,
          body: ok(
            makeBooking({
              payments: [
                {
                  attempt_no: 1,
                  status: "rejected",
                  uploaded_at: "2026-12-01T01:30:00Z",
                  reviewed_at: "2026-12-01T02:00:00Z",
                  reject_reason: "Nominal tidak sesuai",
                  proof_mime: "image/jpeg",
                },
              ],
            }),
          ),
        },
      ],
    });
    renderWithProviders(<BookingDetailPage code={BOOKING_CODE} />);

    expect(await screen.findByText("Alasan penolakan: Nominal tidak sesuai")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Unduh bukti percobaan 1" })).toHaveAttribute(
      "href",
      `/api/v1/me/bookings/${BOOKING_CODE}/payments/1/proof`,
    );
  });

  it("cancels after confirmation and shows the cancelled state with the reason", async () => {
    const cancelled: MyBooking = makeBooking({
      status: "cancelled",
      status_reason: "Ganti jadwal",
      can_cancel: false,
      payment_instructions: null,
      timeline: [
        {
          from_status: null,
          to_status: "pending_payment",
          actor_type: "customer",
          reason: null,
          at: "2026-12-01T01:00:00Z",
        },
        {
          from_status: "pending_payment",
          to_status: "cancelled",
          actor_type: "customer",
          reason: "Ganti jadwal",
          at: "2026-12-01T02:00:00Z",
        },
      ],
    });
    const calls = mockApi({
      detail: [{ status: 200, body: ok(makeBooking()) }],
      cancel: { status: 200, body: ok(cancelled) },
    });
    const user = userEvent.setup();
    renderWithProviders(<BookingDetailPage code={BOOKING_CODE} />);

    await user.click(await screen.findByRole("button", { name: "Batalkan" }));
    const dialog = await screen.findByRole("dialog", { name: "Batalkan pemesanan?" });
    await user.type(within(dialog).getByLabelText(/Alasan/), "Ganti jadwal");
    await user.click(within(dialog).getByRole("button", { name: "Ya, batalkan" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Ganti jadwal", { selector: "div" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Batalkan" })).not.toBeInTheDocument();
    const post = calls.find((call) => call.method === "POST")!;
    expect(post.path).toBe(`/me/bookings/${BOOKING_CODE}/cancel`);
    expect(post.body).toEqual({ reason: "Ganti jadwal" });
  });

  it("shows the server error when cancelling is no longer allowed", async () => {
    mockApi({
      detail: [{ status: 200, body: ok(makeBooking()) }],
      cancel: {
        status: 409,
        body: fail(409, "Perubahan status tidak diizinkan.", [
          {
            field: null,
            code: "invalid_status_transition",
            message: "Perubahan status tidak diizinkan.",
          },
        ]),
      },
    });
    const user = userEvent.setup();
    renderWithProviders(<BookingDetailPage code={BOOKING_CODE} />);

    await user.click(await screen.findByRole("button", { name: "Batalkan" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Ya, batalkan" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Perubahan status tidak diizinkan.",
    );
  });

  it("shows not found for an unknown code", async () => {
    mockApi({ detail: [{ status: 404, body: fail(404, "x") }] });
    renderWithProviders(<BookingDetailPage code="RAC-000000-0000" />);

    expect(await screen.findByText("Pemesanan tidak ditemukan")).toBeInTheDocument();
  });
});
