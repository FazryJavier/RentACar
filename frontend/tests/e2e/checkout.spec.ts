import { expect, test, type APIRequestContext } from "@playwright/test";

// Needs the backend with seed data (an active car whose branch is open 09:00–11:00 WIB).
// Registers a fresh fictional customer (@example.test) and leaves one pending booking behind,
// on a random future date so repeated runs do not collide.

const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const email = `e2e-checkout-${stamp}@example.test`;
const password = `Demo${stamp}a`;

type Car = { slug: string; branch: { slug: string } };

function wibIso(daysAhead: number, hour: number): string {
  const day = new Date(Date.now() + daysAhead * 86_400_000);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(day);
  return `${date}T${String(hour).padStart(2, "0")}:00:00+07:00`;
}

/** A car and a two-day window it is free for, or null without seed data. */
async function availableWindow(request: APIRequestContext) {
  const response = await request.get("/api/v1/public/cars?per_page=12");
  const cars: Car[] = response.ok() ? (await response.json()).data : [];
  for (const car of cars) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const offset = 10 + Math.floor(Math.random() * 70);
      const pickupAt = wibIso(offset, 10);
      const returnAt = wibIso(offset + 2, 10);
      const query = new URLSearchParams({
        branch: car.branch.slug,
        pickup_at: pickupAt,
        return_at: returnAt,
      });
      const check = await request.get(`/api/v1/public/cars/${car.slug}/availability?${query}`);
      if (check.ok() && (await check.json()).data.available) {
        return { car, pickupAt, returnAt, query };
      }
    }
  }
  return null;
}

test.describe.configure({ timeout: 120_000 });

test("guest books a car through login detour and lands on the payment page", async ({
  page,
  request,
}) => {
  const window = await availableWindow(request);
  test.skip(window === null, "No available car in the catalog (run the seeders).");
  const { car, query } = window!;
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.goto(`/armada/${car.slug}?${query}`);
  const card = page.getByRole("complementary", { name: "Pesan mobil" });
  await expect(card.getByText(/^Tersedia$/)).toBeVisible({ timeout: 30_000 });
  await card.getByRole("link", { name: "Pesan Sekarang" }).click();

  // Guests go to the login page with the checkout (and its query) as `next`.
  await expect(page).toHaveURL(/\/masuk\?next=%2Fcheckout%3F/);
  const next = new URL(page.url()).searchParams.get("next")!;

  await page.goto(`/daftar?next=${encodeURIComponent(next)}`);
  const main = page.getByRole("main");
  await main.getByLabel(/Nama lengkap/).fill("Pelanggan Checkout");
  await main.getByLabel(/^Email/).fill(email);
  await main.getByLabel(/No\. HP/).fill("0812 3456 7890");
  await main.getByLabel(/^Kata sandi/).fill(password);
  await main.getByLabel(/Konfirmasi kata sandi/).fill(password);
  await page.getByRole("button", { name: "Daftar" }).click();

  // Back on the checkout with the same car and dates, renter data from the profile.
  await expect(page).toHaveURL(
    (url) => url.pathname === "/checkout" && url.searchParams.get("car") === car.slug,
    { timeout: 30_000 },
  );
  // The first visit compiles the checkout route on a fresh dev server: allow time.
  await expect(page.getByRole("heading", { level: 1, name: "Data penyewa" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByLabel(/Nama penyewa/)).toHaveValue("Pelanggan Checkout");
  await expect(page.getByText("Total").first()).toBeVisible();

  await page.getByLabel(/Nomor SIM/).fill("1234 5678 9012");
  await page.getByRole("button", { name: "Buat Pemesanan" }).click();
  await expect(page.getByText("Setujui syarat & ketentuan untuk melanjutkan")).toBeVisible();

  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Buat Pemesanan" }).click();

  await expect(page).toHaveURL(/\/pemesanan\/RAC-\d{6}-[A-Z0-9]{4}\/bayar$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1, name: /Pembayaran RAC-/ })).toBeVisible();
  await expect(page.getByText("Simulasi — jangan transfer uang sungguhan")).toBeVisible();
  await expect(page.getByText("Transfer ke rekening (fiktif)")).toBeVisible();
});

test("checkout without a selection points to the fleet page", async ({ page }) => {
  await page.goto("/masuk");
  await page.goto("/daftar");
  const main = page.getByRole("main");
  await main.getByLabel(/Nama lengkap/).fill("Pelanggan Kosong");
  await main.getByLabel(/^Email/).fill(`e2e-empty-${stamp}@example.test`);
  await main.getByLabel(/No\. HP/).fill("0812 3456 7891");
  await main.getByLabel(/^Kata sandi/).fill(password);
  await main.getByLabel(/Konfirmasi kata sandi/).fill(password);
  await page.getByRole("button", { name: "Daftar" }).click();
  await expect(page.getByRole("button", { name: "Akun Pelanggan" })).toBeVisible();

  await page.goto("/checkout");
  await expect(page.getByText("Belum ada mobil yang dipilih")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Lihat Armada" })).toHaveAttribute(
    "href",
    "/armada",
  );
});
