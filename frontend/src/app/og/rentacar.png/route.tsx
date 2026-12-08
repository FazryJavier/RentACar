import { ImageResponse } from "next/og";
import { OG_COLORS } from "@/lib/seo/og-colors";

/**
 * Default Open Graph image (1200×630 PNG), prerendered at build time. It mirrors the on-dark
 * wordmark of the site header. The default ImageResponse font is used, so nothing is fetched.
 */
export function GET() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "0 96px",
        backgroundColor: OG_COLORS.navy900,
        color: OG_COLORS.textOnDark,
      }}
    >
      <div style={{ display: "flex", fontSize: 112, fontWeight: 800, letterSpacing: -2 }}>
        <span>Rent</span>
        <span style={{ color: OG_COLORS.accentSoft }}>A</span>
        <span>Car</span>
      </div>
      <div style={{ display: "flex", marginTop: 24, fontSize: 44, lineHeight: 1.3, maxWidth: 900 }}>
        Sewa mobil dengan model 3D dan catatan kondisi
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 56,
          fontSize: 28,
          color: OG_COLORS.textOnDarkMuted,
        }}
      >
        Proyek demo — semua transaksi simulasi
      </div>
    </div>,
    { width: 1200, height: 630 },
  );
}
