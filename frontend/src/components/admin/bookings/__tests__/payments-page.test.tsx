import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentsPage } from "@/components/admin/bookings/payments-page";
import { mockApi, ok, okPage } from "../../../../../tests/unit/api-mock";
import { nav } from "../../../../../tests/unit/navigation-mock";
import { renderWithProviders } from "../../../../../tests/unit/render-with-providers";
import { queueItem } from "./fixtures";

vi.mock("next/navigation", async () =>
  (await import("../../../../../tests/unit/navigation-mock")).navigationModule(),
);

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => nav.reset("/admin/pembayaran"));

const QUEUE = "GET /admin/payments?page=1&per_page=10";

describe("PaymentsPage", () => {
  it("lists waiting proofs with a preview and a PDF link", async () => {
    mockApi({
      [QUEUE]: {
        status: 200,
        body: okPage(
          [
            queueItem,
            {
              ...queueItem,
              id: 32,
              proof_mime: "application/pdf",
              booking: { ...queueItem.booking, id: 6, code: "RAC-261201-AB12" },
            },
          ],
          { per_page: 10 },
        ),
      },
    });
    renderWithProviders(<PaymentsPage />);

    expect(await screen.findByText(/2 menunggu/)).toBeInTheDocument();
    const cards = screen.getAllByRole("listitem");
    expect(within(cards[0]!).getByRole("img")).toHaveAttribute(
      "src",
      "/api/v1/admin/payments/31/proof",
    );
    expect(within(cards[1]!).getByRole("link", { name: /Unduh bukti PDF/ })).toHaveAttribute(
      "href",
      "/api/v1/admin/payments/32/proof",
    );
    expect(within(cards[0]!).getByRole("link", { name: "RAC-261201-K7QX" })).toHaveAttribute(
      "href",
      "/admin/pemesanan/5",
    );
  });

  it("accepts a proof and refreshes the queue", async () => {
    const calls = mockApi({
      [QUEUE]: [
        { status: 200, body: okPage([queueItem], { per_page: 10 }) },
        { status: 200, body: okPage([], { per_page: 10 }) },
      ],
      "POST /admin/payments/31/verify": { status: 200, body: ok(null) },
    });
    renderWithProviders(<PaymentsPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Terima" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Terima" }),
    );

    expect(await screen.findByText("Tidak ada bukti yang menunggu")).toBeInTheDocument();
    await waitFor(() =>
      expect(calls.some((call) => call.key === "POST /admin/payments/31/verify")).toBe(true),
    );
  });

  it("shows an empty state", async () => {
    mockApi({ [QUEUE]: { status: 200, body: okPage([], { per_page: 10 }) } });
    renderWithProviders(<PaymentsPage />);

    expect(await screen.findByText("Tidak ada bukti yang menunggu")).toBeInTheDocument();
  });
});
