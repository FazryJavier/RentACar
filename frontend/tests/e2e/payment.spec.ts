import { expect, test, type APIRequestContext } from "@playwright/test";

// Needs the backend with seed data (an active car whose branch is open 10:00 WIB). Registers a
// fresh fictional customer (@example.test), books a random future date and uploads a PNG proof;
// the booking stays waiting for verification in the local database.

const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const email = `e2e-payment-${stamp}@example.test`;
const password = `Demo${stamp}a`;

// 1 × 1 px PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

type Car = { slug: string; branch: { slug: string } };

function wibIso(daysAhead: number, hour: number): string {
  const day = new Date(Date.now() + daysAhead * 86_400_000);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(day);
  return `${date}T${String(hour).padStart(2, "0")}:00:00+07:00`;
}

async function availableCheckout(request: APIRequestContext): Promise<string | null> {
  const response = await request.get("/api/v1/public/cars?per_page=12");
  const cars: Car[] = response.ok() ? (await response.json()).data : [];
  for (const car of cars) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const offset = 10 + Math.floor(Math.random() * 70);
      const pickupAt = wibIso(offset, 10);
      const returnAt = wibIso(offset + 1, 10);
      const query = new URLSearchParams({
        branch: car.branch.slug,
        pickup_at: pickupAt,
        return_at: returnAt,
      });
      const check = await request.get(`/api/v1/public/cars/${car.slug}/availability?${query}`);
      if (check.ok() && (await check.json()).data.available) {
        return `/checkout?${new URLSearchParams({ car: car.slug, pickup_at: pickupAt, return_at: returnAt })}`;
      }
    }
  }
  return null;
}

test.describe.configure({ timeout: 120_000 });

test("customer uploads a transfer proof and waits for verification", async ({ page, request }) => {
  const checkout = await availableCheckout(request);
  test.skip(checkout === null, "No available car in the catalog (run the seeders).");
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.goto(`/daftar?next=${encodeURIComponent(checkout!)}`);
  const main = page.getByRole("main");
  await main.getByLabel(/Nama lengkap/).fill("Pelanggan Bayar");
  await main.getByLabel(/^Email/).fill(email);
  await main.getByLabel(/No\. HP/).fill("0812 3456 7890");
  await main.getByLabel(/^Kata sandi/).fill(password);
  await main.getByLabel(/Konfirmasi kata sandi/).fill(password);
  await page.getByRole("button", { name: "Daftar" }).click();

  // The first visit compiles the checkout route on a fresh dev server: allow time.
  await expect(page.getByRole("heading", { level: 1, name: "Data penyewa" })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByLabel(/Nomor SIM/).fill("1234 5678 9012");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Buat Pemesanan" }).click();

  await expect(page.getByText("Simulasi — jangan transfer uang sungguhan")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("button", { name: "Kirim Bukti" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "bukti.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Kirim Bukti" }).click();

  await expect(page.getByText("Bukti diterima — menunggu verifikasi admin")).toBeVisible();
  const download = page.getByRole("link", { name: /Unduh bukti yang dikirim/ });
  await expect(download).toHaveAttribute("href", /\/payments\/1\/proof$/);

  // The link downloads the proof as an attachment (headers are covered by the backend tests).
  const [file] = await Promise.all([page.waitForEvent("download"), download.click()]);
  expect(file.suggestedFilename()).toMatch(/^bukti-RAC-\d{6}-[A-Z0-9]{4}-1\.png$/);
});
