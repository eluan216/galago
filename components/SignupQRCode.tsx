import { QRCodeSVG } from "qrcode.react";
import { GalagoMark } from "@/components/logo";

export function SignupQRCode({
  value,
  size = 208,
}: {
  value: string;
  size?: number;
}) {
  const markSize = Math.round(size * 0.25);

  return (
    <div
      className="relative inline-flex rounded-2xl bg-white p-2"
      style={{ width: size + 16, height: size + 16 }}
    >
      <QRCodeSVG
        value={value}
        size={size}
        level="H"
        includeMargin
        bgColor="#ffffff"
        fgColor="#0f0b3b"
        title="Galago sign-up QR code"
      />
      <span
        className="absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-xl border-4 border-white bg-white"
        style={{ width: markSize, height: markSize }}
      >
        <GalagoMark className="h-3/4 w-3/4" />
      </span>
    </div>
  );
}
