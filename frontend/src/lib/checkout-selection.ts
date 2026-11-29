/**
 * The car and dates chosen before checkout, kept in sessionStorage so they survive the login
 * detour even when the query string is lost. Storage may be unavailable (private mode): every
 * access is wrapped and failures are ignored.
 */
export type CheckoutSelection = { car: string; pickupAt: string; returnAt: string };

const KEY = "rentacar.checkout";
const SLUG = /^[a-z0-9][a-z0-9-]{0,159}$/;

export function isSelection(value: unknown): value is CheckoutSelection {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const item = value as Record<string, unknown>;
  return (
    typeof item.car === "string" &&
    SLUG.test(item.car) &&
    typeof item.pickupAt === "string" &&
    !Number.isNaN(Date.parse(item.pickupAt)) &&
    typeof item.returnAt === "string" &&
    !Number.isNaN(Date.parse(item.returnAt))
  );
}

export function saveSelection(selection: CheckoutSelection): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(selection));
  } catch {
    // Storage unavailable: the URL still carries the selection.
  }
}

export function loadSelection(): CheckoutSelection | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    return isSelection(value) ? value : null;
  } catch {
    return null;
  }
}

export function clearSelection(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Selection from the checkout URL (`car`, `pickup_at`, `return_at`), or null when incomplete. */
export function selectionFromParams(params: URLSearchParams): CheckoutSelection | null {
  const value = {
    car: params.get("car") ?? "",
    pickupAt: params.get("pickup_at") ?? "",
    returnAt: params.get("return_at") ?? "",
  };
  return isSelection(value) ? value : null;
}

export function checkoutHref(selection: CheckoutSelection): string {
  return `/checkout?${new URLSearchParams({
    car: selection.car,
    pickup_at: selection.pickupAt,
    return_at: selection.returnAt,
  }).toString()}`;
}
