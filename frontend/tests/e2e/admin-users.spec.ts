import { expect, test, type Page } from "@playwright/test";

// Needs the backend and a Super Admin account from the environment (never committed):
// E2E_SUPER_ADMIN_EMAIL / E2E_SUPER_ADMIN_PASSWORD. A fresh fictional customer (@example.test)
// registers, is blocked and refused at login, then unblocked; the audit log shows both changes.
// The customer stays in the local database.
const adminEmail = process.env.E2E_SUPER_ADMIN_EMAIL;
const adminPassword = process.env.E2E_SUPER_ADMIN_PASSWORD;

test.skip(!adminEmail || !adminPassword, "Set E2E_SUPER_ADMIN_EMAIL and E2E_SUPER_ADMIN_PASSWORD.");

const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const customerEmail = `e2e-block-${stamp}@example.test`;
const customerName = `Pelanggan Blokir ${stamp}`;
const password = `Demo${stamp}a`;

async function register(page: Page) {
  await page.goto("/daftar");
  const main = page.getByRole("main");
  await main.getByLabel(/Nama lengkap/).fill(customerName);
  await main.getByLabel(/^Email/).fill(customerEmail);
  await main.getByLabel(/No\. HP/).fill("0812 3456 7890");
  await main.getByLabel(/^Kata sandi/).fill(password);
  await main.getByLabel(/Konfirmasi kata sandi/).fill(password);
  await page.getByRole("button", { name: "Daftar" }).click();
  await expect(page).not.toHaveURL(/\/daftar/, { timeout: 30_000 });
}

async function customerLogin(page: Page) {
  await page.goto("/masuk");
  const main = page.getByRole("main");
  await main.getByLabel(/^Email/).fill(customerEmail);
  await main.getByLabel(/^Kata sandi/).fill(password);
  await main.getByRole("button", { name: "Masuk", exact: true }).click();
}

async function adminLogin(page: Page, path: string) {
  await page.goto(path);
  await expect(async () => {
    await page.getByLabel(/^Email/).fill(adminEmail!);
    await page.getByLabel(/^Kata sandi/).fill(adminPassword!);
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page).toHaveURL(/\/admin\/pelanggan/, { timeout: 5000 });
  }).toPass({ timeout: 30_000 });
}

test.describe.configure({ timeout: 180_000 });

test("Super Admin blocks and unblocks a customer; the audit log records it", async ({
  browser,
}) => {
  const customer = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await register(customer);
  await customer.close();

  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await adminLogin(page, `/admin/pelanggan?q=${encodeURIComponent(customerEmail)}`);
  await page.getByRole("link", { name: customerName }).click();
  await expect(page.getByRole("heading", { name: customerName })).toBeVisible({
    timeout: 30_000,
  });

  await page.getByRole("button", { name: "Blokir" }).click();
  const dialog = page.getByRole("dialog", { name: "Blokir pelanggan?" });
  await dialog.getByLabel(/Alasan/).fill("Uji E2E pemblokiran");
  await dialog.getByRole("button", { name: "Blokir" }).click();
  await expect(page.getByText("Akun diblokir: Uji E2E pemblokiran")).toBeVisible();

  const blocked = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await customerLogin(blocked);
  await expect(blocked.getByText("Akun dinonaktifkan. Hubungi admin.")).toBeVisible({
    timeout: 30_000,
  });
  await expect(blocked).toHaveURL(/\/masuk/);
  await blocked.close();

  await page.getByRole("button", { name: "Aktifkan" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Aktifkan" }).click();
  await expect(page.getByText("Pelanggan diaktifkan kembali", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Blokir" })).toBeVisible();

  const unblocked = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await customerLogin(unblocked);
  await expect(unblocked).not.toHaveURL(/\/masuk/, { timeout: 30_000 });
  await unblocked.close();

  await page.goto("/admin/log-audit?filter%5Baction%5D=admin.customer");
  const blockedRow = page.getByRole("button", { name: "Rincian admin.customer.blocked" }).first();
  await expect(blockedRow).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole("button", { name: "Rincian admin.customer.unblocked" }).first(),
  ).toBeVisible();
  await blockedRow.focus();
  await page.keyboard.press("Enter");
  await expect(blockedRow).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText(/Uji E2E pemblokiran/).first()).toBeVisible();
  await page.close();
});
