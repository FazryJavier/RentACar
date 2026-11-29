import type { Metadata } from "next";
import { RequireCustomer } from "@/components/auth/require-customer";
import { CheckoutPage } from "@/components/checkout/checkout-page";

export const metadata: Metadata = { title: "Checkout — RentACar" };

export default function Page() {
  return (
    <RequireCustomer>
      <CheckoutPage />
    </RequireCustomer>
  );
}
