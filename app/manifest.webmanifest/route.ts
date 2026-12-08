import { NextResponse } from "next/server";

const siteUrl =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "https://galagong.com";

export function GET() {
  const body = {
    name: "Galago",
    short_name: "Galago",
    description:
      "Nigerian digital services wallet — Naira, crypto, bills, and social orders.",
    start_url: "/",
    display: "standalone",
    background_color: "#0f0b3b",
    theme_color: "#2a1bf7",
    lang: "en-NG",
    dir: "ltr",
    categories: ["finance", "utilities", "business"],
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
    id: siteUrl,
    scope: "/",
  };

  return NextResponse.json(body, {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
