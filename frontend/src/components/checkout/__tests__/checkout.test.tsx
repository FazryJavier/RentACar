import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detail, price } from "@/components/car-detail/__tests__/fixtures";
import { CheckoutPage } from "@/components/checkout/checkout-page";
import { PaymentPage, remaining } from "@/components/checkout/payment-page";
import { car as similarCar } from "@/components/fleet/__tests__/fixtures";
import type { MyBooking } from "@/lib/bookings";
import { saveSelection } from "@/lib/checkout-selection";
import { customerFixture, fail, ok } from "../../../../tests/unit/api-mock";
import { nav } from "../../../../tests/unit/navigation-mock";
import { renderWithProviders } from "../../../../tests/unit/render-with-providers";

vi.mock("next/navigation", async () =>
  (await import("../../../../tests/unit/navigation-mock")).navigationModule(),
);

const PICKUP = "2026-12-03T09:00:00+07:00";
const RETURN = "2026-12-05T09:00:00+07:00";
const QUERY = new URLSearchParams({
  car: detail.slug,
  pickup_at: PICKUP,
  return_at: RETURN,
}).toString();

const booking: MyBooking = {
  code: "RAC-261201-K7QX",
  status: "pending_payment",
  status_reason: null,
  payment_deadline: "2026-12-01T03:00:00Z",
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
};

type Reply = { status: number; body: unknown };
type Call = { method: string; path: string; body: unknown; headers: Record<string, string> };

/** Routes the API by path prefix; POST /me/bookings answers from `bookings` in order. */
function mockApi(options: { bookings?: Reply[]; profile?: Partial<typeof customerFixture> } = {}) {
  const calls: Call[] = [];
  const queue = [...(options.bookings ?? [{ status: 201, body: ok(booking) }])];
  const reply = ({ status, body }: Reply) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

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
        headers: (init.headers ?? {}) as Record<string, string>,
      });
      if (method === "POST" && path === "/me/bookings") {
        return reply(queue.length > 1 ? queue.shift()! : queue[0]);
      }
      if (path === "/me") {
        return reply({ status: 200, body: ok({ ...customerFixture, ...options.profile }) });
      }
      if (path.startsWith(`/me/bookings/`)) {
        return path.endsWith(booking.code)
          ? reply({ status: 200, body: ok(booking) })
          : reply({
              status: 404,
              body: fail(404, "Data atau alamat yang diminta tidak ditemukan."),
            });
      }
      if (path.includes("/availability?")) {
        return reply({
          status: 200,
          body: ok({ available: true, price, price_token: "token-1", reason: null }),
        });
      }
      if (path.includes("/similar")) {
        return reply({ status: 200, body: ok([similarCar]) });
      }
      if (path === `/public/cars/${detail.slug}`) {
        return reply({ status: 200, body: ok(detail) });
      }
      return reply({ status: 404, body: fail(404, "x") });
    }),
  );
  return calls;
}

const posts = (calls: Call[]) => calls.filter((call) => call.method === "POST");

async function ready() {
  const user = userEvent.setup();
  renderWithProviders(<CheckoutPage />);
  await waitFor(() => expect(screen.getByLabelText(/Nama penyewa/)).toHaveValue("Budi Santoso"));
  await screen.findByText("Total");
  return user;
}

async function submitValid(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Buat Pemesanan" }));
}

beforeEach(() => {
  nav.reset("/checkout", QUERY);
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("checkout", () => {
  it("pre-fills the renter from the profile and shows the summary and price", async () => {
    mockApi();
    await ready();

    expect(screen.getByRole("heading", { level: 1, name: "Data penyewa" })).toBeInTheDocument();
    expect(screen.getByLabelText(/No\. HP/)).toHaveValue("081234567890");
    expect(screen.getByLabelText(/Nomor SIM/)).toHaveValue("123456789012");
    const summary = screen.getByRole("complementary", { name: "Ringkasan pemesanan" });
    expect(within(summary).getByText(detail.name)).toBeInTheDocument();
    expect(within(summary).getByText("Rp2.400.000")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Langkah pemesanan" })).toBeInTheDocument();
  });

  it("requires the terms before sending anything", async () => {
    const calls = mockApi();
    const user = await ready();

    await user.click(screen.getByRole("button", { name: "Buat Pemesanan" }));

    expect(
      await screen.findByText("Setujui syarat & ketentuan untuk melanjutkan"),
    ).toBeInTheDocument();
    expect(posts(calls)).toHaveLength(0);
  });

  it("creates the booking with an idempotency key and opens the payment page", async () => {
    const calls = mockApi();
    const user = await ready();
    saveSelection({ car: detail.slug, pickupAt: PICKUP, returnAt: RETURN });

    await submitValid(user);

    await waitFor(() => expect(nav.push).toHaveBeenCalledWith(`/pemesanan/${booking.code}/bayar`));
    const [post] = posts(calls);
    expect(post.path).toBe("/me/bookings");
    expect(post.headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(post.body).toMatchObject({
      car: detail.slug,
      branch: detail.branch.slug,
      pickup_at: PICKUP,
      return_at: RETURN,
      renter_phone: "081234567890",
      renter_license_number: "123456789012",
      terms_accepted: true,
      price_token: "token-1",
    });
    expect(post.body).not.toHaveProperty("customer_id");
    expect(window.sessionStorage.getItem("rentacar.checkout")).toBeNull();
  });

  it("sends one request for a double click", async () => {
    const calls = mockApi();
    const user = await ready();
    await user.click(screen.getByRole("checkbox"));

    const button = screen.getByRole("button", { name: "Buat Pemesanan" });
    await act(async () => {
      button.click();
      button.click();
    });

    await waitFor(() => expect(nav.push).toHaveBeenCalled());
    expect(posts(calls)).toHaveLength(1);
  });

  it("asks before using a changed price and resends with the new token and a new key", async () => {
    const newPrice = {
      ...price,
      daily_price: 1_000_000,
      rental_subtotal: 2_000_000,
      total_amount: 2_500_000,
    };
    const calls = mockApi({
      bookings: [
        {
          status: 409,
          body: fail(409, "Harga sudah berubah.", [
            {
              field: null,
              code: "price_changed",
              message: "Harga sudah berubah.",
              details: { price: newPrice, price_token: "token-2" },
            },
          ]),
        },
        { status: 201, body: ok(booking) },
      ],
    });
    const user = await ready();
    await submitValid(user);

    const dialog = await screen.findByRole("dialog", { name: "Harga sudah berubah" });
    expect(within(dialog).getByText("Rp2.500.000")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Lanjutkan dengan harga baru" }));

    await waitFor(() => expect(posts(calls)).toHaveLength(2));
    const [first, second] = posts(calls);
    expect((second.body as { price_token: string }).price_token).toBe("token-2");
    expect(second.headers["Idempotency-Key"]).not.toBe(first.headers["Idempotency-Key"]);
    await waitFor(() => expect(nav.push).toHaveBeenCalled());
  });

  it("offers similar cars when the car was just taken", async () => {
    mockApi({
      bookings: [
        {
          status: 409,
          body: fail(409, "Maaf, mobil ini baru saja dipesan untuk jadwal tersebut.", [
            { field: null, code: "car_unavailable", message: "x" },
          ]),
        },
      ],
    });
    const user = await ready();
    await submitValid(user);

    const dialog = await screen.findByRole("dialog", { name: "Maaf, mobil ini baru saja dipesan" });
    const link = await within(dialog).findByRole("link", { name: new RegExp(similarCar.name) });
    expect(link.getAttribute("href")).toContain(`/armada/${similarCar.slug}?`);
    expect(link.getAttribute("href")).toContain("pickup_at=");
  });

  it("shows server field errors and the missing license without losing the selection", async () => {
    mockApi({
      bookings: [
        {
          status: 422,
          body: fail(422, "Lengkapi nomor SIM untuk melanjutkan pemesanan.", [
            {
              field: "renter_license_number",
              code: "profile_incomplete",
              message: "Lengkapi nomor SIM untuk melanjutkan pemesanan.",
            },
          ]),
        },
      ],
    });
    const user = await ready();
    await submitValid(user);

    expect(
      await screen.findByText("Lengkapi nomor SIM untuk melanjutkan pemesanan."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Nomor SIM/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(detail.name)).toBeInTheDocument();
  });

  it("explains the open booking limit with a link to the bookings", async () => {
    mockApi({
      bookings: [
        {
          status: 422,
          body: fail(
            422,
            "Selesaikan atau batalkan pemesanan yang menunggu pembayaran terlebih dahulu.",
            [{ field: null, code: "open_booking_limit", message: "x" }],
          ),
        },
      ],
    });
    const user = await ready();
    await submitValid(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Selesaikan atau batalkan pemesanan",
    );
    expect(screen.getByRole("link", { name: "Lihat pemesanan saya" })).toHaveAttribute(
      "href",
      "/pemesanan",
    );
  });

  it("tells a blocked customer to contact the admin", async () => {
    mockApi({
      bookings: [
        {
          status: 403,
          body: fail(403, "Akun dinonaktifkan.", [
            { field: null, code: "account_blocked", message: "x" },
          ]),
        },
      ],
    });
    const user = await ready();
    await submitValid(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Hubungi admin");
  });

  it("restores the selection from storage after the login detour", async () => {
    mockApi();
    nav.reset("/checkout", "");
    saveSelection({ car: detail.slug, pickupAt: PICKUP, returnAt: RETURN });

    renderWithProviders(<CheckoutPage />);

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith(`/checkout?${QUERY}`));
  });

  it("points to the fleet page without a selection", async () => {
    mockApi();
    nav.reset("/checkout", "");

    renderWithProviders(<CheckoutPage />);

    expect(await screen.findByText("Belum ada mobil yang dipilih")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lihat Armada" })).toHaveAttribute("href", "/armada");
  });
});

describe("payment page", () => {
  it("shows the code, the simulated transfer and the deadline", async () => {
    mockApi();
    renderWithProviders(<PaymentPage code={booking.code} />);

    expect(
      await screen.findByRole("heading", { level: 1, name: /Pembayaran RAC-261201-K7QX/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("Simulasi — jangan transfer uang sungguhan")).toBeInTheDocument();
    expect(screen.getByText("1234567890")).toBeInTheDocument();
    expect(screen.getAllByText("Rp2.400.000").length).toBeGreaterThan(0);
    expect(screen.getByText(/Bayar sebelum/)).toHaveTextContent("WIB");
    expect(screen.getByText(/Bayar sebelum/).textContent).not.toMatch(/WIB WIB/);
  });

  it("shows not found for another customer's code", async () => {
    mockApi();
    renderWithProviders(<PaymentPage code="RAC-261201-ZZZZ" />);
    expect(await screen.findByText("Pemesanan tidak ditemukan")).toBeInTheDocument();
  });

  it("formats the time left and stops at zero", () => {
    const now = Date.parse("2026-12-01T01:00:00Z");
    expect(remaining("2026-12-01T03:00:05Z", now)).toBe("02:00:05");
    expect(remaining("2026-12-01T00:59:59Z", now)).toBeNull();
  });
});
