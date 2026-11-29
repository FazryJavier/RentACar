import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireCustomer } from "@/components/auth/require-customer";
import { PaymentPage } from "@/components/checkout/payment-page";

export const metadata: Metadata = { title: "Pembayaran — RentACar" };

const CODE = /^RAC-\d{6}-[A-Z0-9]{4}$/;

async function Payment({ params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  const code = decodeURIComponent(kode).toUpperCase();
  return (
    <RequireCustomer>
      <PaymentPage code={CODE.test(code) ? code : "RAC-000000-0000"} />
    </RequireCustomer>
  );
}

export default function Page({ params }: { params: Promise<{ kode: string }> }) {
  return (
    <Suspense>
      <Payment params={params} />
    </Suspense>
  );
}
