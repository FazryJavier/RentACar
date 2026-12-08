import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { indexingAllowed, siteUrl } from "@/lib/seo/site";
import "./globals.css";
import { Providers } from "./providers";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-plus-jakarta-sans",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: "RentACar",
  description: "Proyek demo aplikasi penyewaan mobil. Semua transaksi adalah simulasi.",
  robots: indexingAllowed() ? undefined : { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={plusJakartaSans.variable}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
