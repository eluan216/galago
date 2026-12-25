import { QRCodeSVG } from "qrcode.react";
import { GalagoMark } from "@/components/logo";

/**
 * Galago signup QR — high-contrast ink modules on white,
 * dashed electric frame, centered bushbaby mark (level H for logo hole).
 */
export function SignupQRCode({
  value,
  size = 168,
}: {
  value: string;
  size?: number;
}) {
  const markSize = Math.round(size * 0.22);

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
      aria-label="Scan to sign up for Galago"
    >
      <QRCodeSVG
        value={value}
        size={size}
        level="H"
        marginSize={2}
        bgColor="#ffffff"
        fgColor="#0f0b3b"
        title="Galago sign-up QR code"
        className="rounded-xl"
      />
      <span
        className="pointer-events-none absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-2xl border-[3px] border-white bg-white shadow-[0_2px_8px_rgba(15,11,59,0.12)]"
        style={{ width: markSize + 10, height: markSize + 10 }}
      >
        <span
          className="grid place-items-center rounded-xl bg-[var(--bl)]"
          style={{ width: markSize, height: markSize }}
        >
          <GalagoMark className="h-[72%] w-[72%]" festive={false} />
        </span>
      </span>
    </div>
  );
}
