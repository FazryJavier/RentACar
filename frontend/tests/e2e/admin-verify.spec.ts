import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// Needs the backend with seed data and an admin account from the environment (never committed):
// E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD, for a Super Admin or the staff of the booked car's branch.
// A fresh fictional customer (@example.test) books a random future date and uploads a proof;
// the admin accepts it from the queue. The confirmed booking stays in the local database.
const adminEmail = process.env.E2E_ADMIN_EMAIL;
const adminPassword = process.env.E2E_ADMIN_PASSWORD;

test.skip(!adminEmail || !adminPassword, "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD.");

const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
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

/** Registers a customer, books and uploads a proof; returns the booking code. */
async function bookAndUpload(page: Page, checkout: string): Promise<string> {
  await page.goto(`/daftar?next=${encodeURIComponent(checkout)}`);
  const main = page.getByRole("main");
  await main.getByLabel(/Nama lengkap/).fill("Pelanggan Verifikasi");
  await main.getByLabel(/^Email/).fill(`e2e-verify-${stamp}@example.test`);
  await main.getByLabel(/No\. HP/).fill("0812 3456 7890");
  await main.getByLabel(/^Kata sandi/).fill(password);
  await main.getByLabel(/Konfirmasi kata sandi/).fill(password);
  await page.getByRole("button", { name: "Daftar" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Data penyewa" })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByLabel(/Nomor SIM/).fill("1234 5678 9012");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Buat Pemesanan" }).click();
  await expect(page).toHaveURL(/\/pemesanan\/RAC-\d{6}-[A-Z0-9]{4}\/bayar$/, { timeout: 30_000 });
  const code = page.url().match(/RAC-\d{6}-[A-Z0-9]{4}/)![0];

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "bukti.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Kirim Bukti" }).click();
  await expect(page.getByText("Bukti diterima — menunggu verifikasi admin")).toBeVisible();
  return code;
}

async function adminLogin(page: Page, path: string) {
  await page.goto(path);
  await expect(async () => {
    await page.getByLabel(/^Email/).fill(adminEmail!);
    await page.getByLabel(/^Kata sandi/).fill(adminPassword!);
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`), { timeout: 5000 });
  }).toPass({ timeout: 30_000 });
}

test.describe.configure({ timeout: 180_000 });

test("admin accepts an uploaded proof from the queue", async ({ browser, request }) => {
  const checkout = await availableCheckout(request);
  test.skip(checkout === null, "No available car in the catalog (run the seeders).");

  const customer = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const code = await bookAndUpload(customer, checkout!);
  await customer.close();

  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await adminLogin(page, "/admin/pembayaran");
  await expect(page.getByRole("heading", { name: "Antrean verifikasi" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    page
      .getByRole("navigation", { name: "Menu admin" })
      .getByRole("link", { name: /^Pembayaran\s*, \d+ menunggu verifikasi$/ }),
  ).toBeVisible();

  // The queue is oldest first: page through until this booking's card shows up.
  const queue = page.getByRole("list", { name: "Bukti pembayaran menunggu verifikasi" });
  await expect(queue).toBeVisible();
  const card = queue
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: code, exact: true }) });
  for (let pageNo = 1; pageNo < 20 && !(await card.isVisible()); pageNo++) {
    await page.getByRole("button", { name: /Berikutnya/ }).click();
    await expect(queue).toBeVisible();
  }
  await expect(card).toBeVisible();

  await expect(card.getByRole("img", { name: new RegExp(code) })).toBeVisible();
  await card.getByRole("button", { name: "Terima" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Terima" }).click();
  await expect(page.getByText("Pembayaran diterima, pemesanan dikonfirmasi")).toBeVisible();
  await expect(page.getByRole("link", { name: code, exact: true })).toHaveCount(0);

  await page.goto(`/admin/pemesanan?q=${code}`);
  await page.getByRole("link", { name: code, exact: true }).click();
  await expect(page.getByRole("heading", { name: code })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Dikonfirmasi").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Tandai Berjalan" })).toBeVisible();
  await page.close();
});
