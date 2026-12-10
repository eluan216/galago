import { ImageResponse } from "next/og";

export const alt = "Galago — digital services, one wallet for Nigeria";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#2a1bf7",
          padding: "64px 72px",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 22,
              backgroundColor: "#c8f51b",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#0f0b3b",
              fontSize: 40,
              fontWeight: 800,
            }}
          >
            G
          </div>
          <div style={{ fontSize: 44, fontWeight: 800, letterSpacing: -1 }}>
            Galago
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              fontSize: 76,
              fontWeight: 800,
              lineHeight: 1.05,
              letterSpacing: -2,
              maxWidth: 940,
            }}
          >
            Your digital services. One wallet.
          </div>
          <div style={{ marginTop: 26, fontSize: 32, color: "#dcd8ff" }}>
            Airtime, data, bills and travel eSIMs. Naira wallet for Nigeria.
          </div>
        </div>

        <div style={{ display: "flex", gap: 16, fontSize: 26, fontWeight: 700 }}>
          <div
            style={{
              backgroundColor: "#c8f51b",
              color: "#0f0b3b",
              padding: "10px 24px",
              borderRadius: 999,
            }}
          >
            galagong.com
          </div>
          <div
            style={{
              backgroundColor: "#ffffff",
              color: "#0f0b3b",
              padding: "10px 24px",
              borderRadius: 999,
            }}
          >
            Paystack · USDT
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
