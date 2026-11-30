import { vi } from "vitest";

/** Shared state for the `next/navigation` mock used in component tests. */
export const nav = {
  pathname: "/",
  search: "",
  params: {} as Record<string, string>,
  replace: vi.fn(),
  push: vi.fn(),
  reset(pathname = "/", search = "") {
    nav.pathname = pathname;
    nav.search = search;
    nav.params = {};
    nav.replace.mockReset();
    nav.push.mockReset();
  },
};

export function navigationModule() {
  return {
    usePathname: () => nav.pathname,
    useParams: () => nav.params,
    useSearchParams: () => new URLSearchParams(nav.search),
    useRouter: () => ({
      replace: nav.replace,
      push: nav.push,
      refresh: vi.fn(),
      back: vi.fn(),
      prefetch: vi.fn(),
    }),
  };
}
