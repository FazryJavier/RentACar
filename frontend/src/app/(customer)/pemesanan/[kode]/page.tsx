import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireCustomer } from "@/components/auth/require-customer";
import { BookingDetailPage } from "@/components/bookings/booking-detail-page";

export const metadata: Metadata = { title: "Detail Pemesanan — RentACar" };

const CODE = /^RAC-\d{6}-[A-Z0-9]{4}$/;

async function Detail({ params }: { params: Promise<{ kode: string }> }) {
  const code = decodeURIComponent((await params).kode).toUpperCase();
  return (
    <RequireCustomer>
      <BookingDetailPage code={CODE.test(code) ? code : "RAC-000000-0000"} />
    </RequireCustomer>
  );
}

export default function Page({ params }: { params: Promise<{ kode: string }> }) {
  return (
    <Suspense>
      <Detail params={params} />
    </Suspense>
  );
}
