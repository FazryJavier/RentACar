import type { Metadata } from "next";
import { FaqView } from "@/components/info/faq-view";
import { publicMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = publicMetadata({
  title: "FAQ — RentACar",
  description:
    "Pertanyaan umum tentang pemesanan, pembayaran, pengambilan mobil, GPS, dan privasi.",
  path: "/faq",
});

export default function FaqPage() {
  return <FaqView />;
}
