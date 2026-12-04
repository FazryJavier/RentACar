import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminsPage } from "@/components/admin/users/admins-page";
import { CURRENT_ADMIN_KEY } from "@/hooks/useCurrentAdmin";
import { fail, mockApi, ok, okPage, superAdminFixture } from "../../../../../tests/unit/api-mock";
import { nav } from "../../../../../tests/unit/navigation-mock";
import { renderWithProviders } from "../../../../../tests/unit/render-with-providers";
import { makeAccount } from "./fixtures";

vi.mock("next/navigation", async () =>
  (await import("../../../../../tests/unit/navigation-mock")).navigationModule(),
);

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => nav.reset("/admin/admin"));

const self = makeAccount({
  id: 1,
  name: "Rina",
  email: "rina@example.test",
  role: "super_admin",
  branch: null,
  is_self: true,
});
const staff = makeAccount();

const BRANCHES = {
  "GET /admin/me": { status: 200, body: ok(superAdminFixture) },
  "GET /admin/branches?per_page=100&sort=name": {
    status: 200,
    body: okPage([{ id: 3, name: "Jakarta Selatan" }]),
  },
};

function renderPage() {
  const result = renderWithProviders(<AdminsPage />);
  result.queryClient.setQueryData(CURRENT_ADMIN_KEY, superAdminFixture);
  return result;
}

async function openRowMenu(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole("button", { name: `Aksi untuk ${name}` }));
}

describe("AdminsPage", () => {
  it("lists accounts with role, branch and status", async () => {
    mockApi({ ...BRANCHES, "GET /admin/admins": { status: 200, body: okPage([self, staff]) } });
    renderPage();

    const row = (await screen.findByText("Sari")).closest("tr")!;
    expect(within(row).getByText("Staf")).toBeInTheDocument();
    expect(within(row).getByText("Jakarta Selatan")).toBeInTheDocument();
    expect(within(row).getByText("Aktif")).toBeInTheDocument();
    expect(within(screen.getByText("Rina").closest("tr")!).getByText("Anda")).toBeInTheDocument();
  });

  it("shows the branch only for Staf and does not send it for a Super Admin", async () => {
    const calls = mockApi({
      ...BRANCHES,
      "GET /admin/admins": { status: 200, body: okPage([self]) },
      "POST /admin/admins": {
        status: 201,
        body: ok(makeAccount({ id: 9, role: "super_admin", branch: null })),
      },
    });
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Tambah admin" }));
    const sheet = await screen.findByRole("dialog", { name: "Tambah admin" });
    expect(within(sheet).getByRole("combobox", { name: /Cabang/ })).toBeInTheDocument();

    within(sheet).getByRole("combobox", { name: /Peran/ }).focus();
    await user.keyboard("{ArrowDown}");
    await user.click(await screen.findByRole("option", { name: "Super Admin" }));
    expect(within(sheet).queryByRole("combobox", { name: /Cabang/ })).not.toBeInTheDocument();

    await user.type(within(sheet).getByLabelText(/^Nama/), "Andi Super");
    await user.type(within(sheet).getByLabelText(/^Email/), "andi@example.test");
    await user.type(within(sheet).getByLabelText(/^Kata sandi/), "rahasia123");
    await user.type(within(sheet).getByLabelText(/^Konfirmasi kata sandi/), "rahasia123");
    await user.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => expect(calls.some((call) => call.key === "POST /admin/admins")).toBe(true));
    const body = calls.find((call) => call.key === "POST /admin/admins")!.body as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({ role: "super_admin", name: "Andi Super", is_active: true });
    expect(body).not.toHaveProperty("branch_id");
  });

  it("requires a branch for Staf", async () => {
    const calls = mockApi({
      ...BRANCHES,
      "GET /admin/admins": { status: 200, body: okPage([self]) },
    });
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Tambah admin" }));
    const sheet = await screen.findByRole("dialog");
    await user.type(within(sheet).getByLabelText(/^Nama/), "Sari Staf");
    await user.type(within(sheet).getByLabelText(/^Email/), "sari2@example.test");
    await user.type(within(sheet).getByLabelText(/^Kata sandi/), "rahasia123");
    await user.type(within(sheet).getByLabelText(/^Konfirmasi kata sandi/), "rahasia123");
    await user.click(screen.getByRole("button", { name: "Simpan" }));

    expect(await within(sheet).findByText("Cabang wajib dipilih untuk Staf")).toBeInTheDocument();
    expect(calls.some((call) => call.key === "POST /admin/admins")).toBe(false);
  });

  it("disables role and active on the own row and offers no delete", async () => {
    mockApi({ ...BRANCHES, "GET /admin/admins": { status: 200, body: okPage([self]) } });
    renderPage();
    const user = userEvent.setup();

    await openRowMenu(user, "Rina");
    expect(screen.queryByRole("menuitem", { name: "Hapus" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Ubah" }));

    const sheet = await screen.findByRole("dialog", { name: "Ubah admin" });
    expect(within(sheet).getByRole("combobox", { name: /Peran/ })).toBeDisabled();
    expect(within(sheet).getByRole("checkbox", { name: /Akun aktif/ })).toBeDisabled();
    expect(within(sheet).getByLabelText(/^Kata sandi baru/)).toBeInTheDocument();
  });

  it("keeps the sheet open with the last Super Admin message", async () => {
    const message = "Minimal harus ada satu Super Admin aktif.";
    const other = makeAccount({ id: 4, name: "Bayu", role: "super_admin", branch: null });
    mockApi({
      ...BRANCHES,
      "GET /admin/admins": { status: 200, body: okPage([self, other]) },
      "PATCH /admin/admins/4": {
        status: 409,
        body: fail(409, message, [{ field: null, code: "last_super_admin", message }]),
      },
    });
    renderPage();
    const user = userEvent.setup();

    await openRowMenu(user, "Bayu");
    await user.click(screen.getByRole("menuitem", { name: "Ubah" }));
    const sheet = await screen.findByRole("dialog", { name: "Ubah admin" });
    await user.click(within(sheet).getByRole("checkbox", { name: /Akun aktif/ }));
    await user.click(screen.getByRole("button", { name: "Simpan" }));

    expect(await within(sheet).findByText(message)).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Ubah admin" })).toBeInTheDocument();
  });
});
