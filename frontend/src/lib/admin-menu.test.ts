import { describe, expect, it } from "vitest";
import { ADMIN_MENU, activeMenuItem, menuFor } from "./admin-menu";

describe("admin menu", () => {
  it("keeps server order and ignores unknown keys", () => {
    expect(menuFor(["cars", "dashboard", "future_module"]).map((item) => item.label)).toEqual([
      "Dashboard",
      "Mobil",
    ]);
  });

  it.each([
    ["/admin", "Dashboard"],
    ["/admin/mobil", "Mobil"],
    ["/admin/mobil/12", "Mobil"],
    ["/admin/log-audit", "Log Audit"],
    ["/admin/profil", undefined],
  ])("marks %s as %s", (path, label) => {
    expect(activeMenuItem(path)?.label).toBe(label);
  });

  it("links every module to its own page", () => {
    expect(ADMIN_MENU.map((item) => item.href)).toEqual([
      "/admin",
      "/admin/pemesanan",
      "/admin/pembayaran",
      "/admin/mobil",
      "/admin/merek",
      "/admin/kategori",
      "/admin/cabang",
      "/admin/pelanggan",
      "/admin/admin",
      "/admin/log-audit",
    ]);
  });
});
