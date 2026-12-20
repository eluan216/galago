import { EMAIL_ICON_PNG_BASE64 } from "@/lib/email/icon-data";

export const dynamic = "force-static";

/** Public 192x192 PNG of the Galago app icon, used by transactional emails. */
export function GET() {
  const bytes = Buffer.from(EMAIL_ICON_PNG_BASE64, "base64");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "public, max-age=86400, s-maxage=31536000, immutable",
    },
  });
}
