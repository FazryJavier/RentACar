import type { Metadata } from "next";
import { RequireCustomer } from "@/components/auth/require-customer";
import { MyBookingsPage } from "@/components/bookings/my-bookings-page";

export const metadata: Metadata = { title: "Pemesanan Saya — RentACar" };

export default function Page() {
  return (
    <RequireCustomer>
      <MyBookingsPage />
    </RequireCustomer>
  );
}
