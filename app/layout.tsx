import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import { SeoJsonLd } from "@/components/SeoJsonLd";
import "./globals.css";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const siteUrl =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "https://galagong.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Galago — Digital services, one wallet | Nigeria",
    template: "%s · Galago",
  },
  description:
    "Galago is a Nigerian digital services wallet. Fund in Naira or crypto, pay airtime and bills, and order social engagements from one dashboard — built for users across Nigeria and Africa.",
  applicationName: "Galago",
  authors: [{ name: "Galago", url: siteUrl }],
  creator: "Galago",
  publisher: "Galago",
  keywords: [
    "Galago",
    "Nigeria wallet",
    "digital services Nigeria",
    "airtime Nigeria",
    "bill payment Nigeria",
    "Paystack",
    "USDT Nigeria",
    "social media engagement",
    "SMM Nigeria",
    "eSIM",
    "crypto wallet Naira",
  ],
  category: "finance",
  alternates: {
    canonical: "/",
    languages: {
      "en-NG": "/",
      en: "/",
    },
  },
  openGraph: {
    type: "website",
    locale: "en_NG",
    url: siteUrl,
    siteName: "Galago",
    title: "Galago — Digital services, one wallet",
    description:
      "One wallet for Nigerian bill payments, airtime, social engagements, and crypto funding. Grow while you sleep.",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "Galago — Digital services, one wallet",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Galago — Digital services, one wallet",
    description:
      "Nigerian digital services wallet: Naira + USDT, bills, airtime, social orders.",
    images: ["/og.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  other: {
    "geo.region": "NG",
    "geo.placename": "Nigeria",
    "geo.position": "9.0820;8.6753",
    ICBM: "9.0820, 8.6753",
    "content-language": "en-NG",
  },
  icons: {
    icon: [{ url: "/favicon.ico" }, { url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/apple-touch-icon.png" }],
  },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#2a1bf7" },
    { media: "(prefers-color-scheme: dark)", color: "#0f0b3b" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-NG" className={display.variable}>
      <body className="min-h-screen antialiased">
        <SeoJsonLd />
        {children}
      </body>
    </html>
  );
}
