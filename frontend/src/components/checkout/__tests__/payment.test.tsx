import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { detail, price } from "@/components/car-detail/__tests__/fixtures";
import { PaymentPage } from "@/components/checkout/payment-page";
import type { MyBooking } from "@/lib/bookings";
import { fail, ok } from "../../../../tests/unit/api-mock";
import { renderWithProviders } from "../../../../tests/unit/render-with-providers";

vi.mock("next/navigation", async () =>
  (await import("../../../../tests/unit/navigation-mock")).navigationModule(),
);

const CODE = "RAC-261201-K7QX";

function booking(overrides: Partial<MyBooking> = {}): MyBooking {
  return {
    code: CODE,
    status: "pending_payment",
    status_reason: null,
    payment_deadline: new Date(Date.now() + 2 * 3600_000).toISOString(),
    car: { slug: detail.slug, name: detail.name, thumbnail: null },
    branch: { slug: detail.branch.slug, name: detail.branch.name },
    pickup_at: "2026-12-03T02:00:00Z",
    return_at: "2026-12-05T02:00:00Z",
    price,
    renter: { name: "Budi Santoso", phone: "6281234567890", license_number_masked: "••••••••9012" },
    notes: null,
    payments: [],
    max_attempts: 3,
    attempts_left: 3,
    payment_instructions: {
      bank: "Bank Demo",
      account_number: "1234567890",
      account_holder: "RentACar Demo",
      amount: price.total_amount,
      is_simulation: true,
    },
    ...overrides,
  };
}

type Reply = { status: number; body: unknown };

/** GET answers from `reads` in order (last one repeats); POST answers `upload`. */
function mockApi(reads: MyBooking[], upload?: Reply) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const queue = [...reads];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url === "/sanctum/csrf-cookie") {
        document.cookie = "XSRF-TOKEN=test; path=/";
        return new Response(null, { status: 204 });
      }
      const method = init.method ?? "GET";
      const path = url.replace("/api/v1", "");
      calls.push({ method, path, body: init.body });
      const reply = ({ status, body }: Reply) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });
      if (method === "POST") {
        return reply(upload ?? { status: 201, body: ok({ attempt_no: 1, status: "pending" }) });
      }
      const next = queue.length > 1 ? queue.shift()! : queue[0];
      return reply({ status: 200, body: ok(next) });
    }),
  );
  return calls;
}

function pngFile(size = 1024) {
  return new File([new Uint8Array(size)], "bukti.png", { type: "image/png" });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("payment page", () => {
  it("shows the simulation warning, transfer details and the upload area", async () => {
    mockApi([booking()]);
    renderWithProviders(<PaymentPage code={CODE} />);

    expect(
      await screen.findByText("Simulasi — jangan transfer uang sungguhan"),
    ).toBeInTheDocument();
    expect(screen.getByText("1234567890")).toBeInTheDocument();
    expect(screen.getByText(/Bayar sebelum/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Unggah bukti transfer" })).toBeInTheDocument();
    expect(screen.getByText("JPG, PNG, PDF · maks 2 MB")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kirim Bukti" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("uploads the proof and switches to waiting for verification", async () => {
    const calls = mockApi(
      [
        booking(),
        booking({
          status: "pending_verification",
          payment_deadline: null,
          payment_instructions: null,
          payments: [
            {
              attempt_no: 1,
              status: "pending",
              uploaded_at: "2026-12-01T01:30:00Z",
              reviewed_at: null,
              reject_reason: null,
              proof_mime: "image/png",
            },
          ],
        }),
      ],
      { status: 201, body: ok({ attempt_no: 1, status: "pending" }) },
    );
    const user = userEvent.setup();
    renderWithProviders(<PaymentPage code={CODE} />);
    await screen.findByRole("heading", { name: "Unggah bukti transfer" });

    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, pngFile());
    await user.click(screen.getByRole("button", { name: "Kirim Bukti" }));

    expect(
      await screen.findByText("Bukti diterima — menunggu verifikasi admin"),
    ).toBeInTheDocument();
    const post = calls.find((call) => call.method === "POST")!;
    expect(post.path).toBe(`/me/bookings/${CODE}/payments`);
    expect((post.body as FormData).get("proof")).toBeInstanceOf(File);
    expect(screen.getByRole("link", { name: /Unduh bukti yang dikirim/ })).toHaveAttribute(
      "href",
      `/api/v1/me/bookings/${CODE}/payments/1/proof`,
    );
  });

  it("checks size on the client before sending", async () => {
    const calls = mockApi([booking()]);
    const user = userEvent.setup({ applyAccept: false });
    renderWithProviders(<PaymentPage code={CODE} />);
    await screen.findByRole("heading", { name: "Unggah bukti transfer" });

    await user.upload(
      document.querySelector('input[type="file"]') as HTMLInputElement,
      pngFile(3 * 1024 * 1024),
    );

    expect(await screen.findByText(/Ukuran file maksimal/)).toBeInTheDocument();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("shows the server message for a rejected file", async () => {
    mockApi([booking()], {
      status: 415,
      body: fail(415, "Unggah JPG, PNG, atau PDF maksimal 2 MB", [
        {
          field: "proof",
          code: "invalid_file_type",
          message: "Unggah JPG, PNG, atau PDF maksimal 2 MB",
        },
      ]),
    });
    const user = userEvent.setup();
    renderWithProviders(<PaymentPage code={CODE} />);
    await screen.findByRole("heading", { name: "Unggah bukti transfer" });

    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, pngFile());
    await user.click(screen.getByRole("button", { name: "Kirim Bukti" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unggah JPG, PNG, atau PDF maksimal 2 MB",
    );
  });

  it("reloads into the expired state when the deadline passed on the server", async () => {
    mockApi(
      [
        booking(),
        booking({
          status: "expired",
          payment_instructions: null,
          status_reason: "Batas waktu pembayaran terlewat.",
        }),
      ],
      {
        status: 409,
        body: fail(409, "Batas waktu pembayaran sudah lewat.", [
          { field: null, code: "payment_deadline_passed", message: "x" },
        ]),
      },
    );
    const user = userEvent.setup();
    renderWithProviders(<PaymentPage code={CODE} />);
    await screen.findByRole("heading", { name: "Unggah bukti transfer" });

    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, pngFile());
    await user.click(screen.getByRole("button", { name: "Kirim Bukti" }));

    expect(await screen.findByText("Waktu pembayaran habis")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cari mobil lagi" })).toHaveAttribute(
      "href",
      "/armada",
    );
  });

  it("shows the last rejection reason and the attempts left", async () => {
    mockApi([
      booking({
        attempts_left: 2,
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
    ]);
    renderWithProviders(<PaymentPage code={CODE} />);

    expect(await screen.findByText("Alasan: Nominal tidak sesuai")).toBeInTheDocument();
    expect(screen.getByText("Sisa kesempatan 2/3")).toBeInTheDocument();
  });

  it("asks the server again when the countdown reaches zero", async () => {
    const calls = mockApi([
      booking({ payment_deadline: new Date(Date.now() + 1500).toISOString() }),
      booking({ status: "expired", payment_instructions: null }),
    ]);
    renderWithProviders(<PaymentPage code={CODE} />);

    expect(
      await screen.findByText("Waktu pembayaran habis", {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(calls.filter((call) => call.method === "GET").length).toBeGreaterThanOrEqual(2),
    );
  });

  it("shows other statuses as text", async () => {
    mockApi([booking({ status: "confirmed", payment_instructions: null })]);
    renderWithProviders(<PaymentPage code={CODE} />);

    expect(await screen.findByText(/Status pemesanan:/)).toHaveTextContent("Dikonfirmasi");
  });
});
