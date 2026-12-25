import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import { SeoJsonLd } from "@/components/SeoJsonLd";
import { HolidayChrome } from "@/components/HolidayChrome";
import { site, siteUrl } from "@/components/seo-content";
import {
  holidayThemeBootScript,
  isChristmasThemeActive,
} from "@/lib/holiday-theme";
import "./globals.css";
import "./motion.css";
import "./holiday.css";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Galago — Digital services, one wallet | Nigeria",
    template: "%s · Galago",
  },
  description: site.description,
  applicationName: "Galago",
  authors: [{ name: "Galago", url: siteUrl }],
  creator: "Galago",
  publisher: "Galago",
  keywords: [
    "Galago",
    "Nigeria wallet",
    "digital services Nigeria",
    "buy airtime Nigeria",
    "buy data Nigeria",
    "pay electricity bill Nigeria",
    "bill payment Nigeria",
    "eSIM Nigeria",
    "travel eSIM plans",
    "naira wallet",
    "Paystack wallet",
    "USDT TRC20 wallet",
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
    siteName: site.name,
    title: "Galago — Digital services, one wallet",
    description:
      "One naira wallet for airtime, data, bills, travel eSIMs and order tracking in Nigeria.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Galago — Digital services, one wallet",
    description:
      "Nigerian digital services wallet: airtime, data, bills, eSIMs and order tracking.",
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
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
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
  const christmas = isChristmasThemeActive();

  return (
    <html
      lang="en-NG"
      className={display.variable}
      data-holiday-theme={christmas ? "christmas" : undefined}
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased">
        <script
          dangerouslySetInnerHTML={{ __html: holidayThemeBootScript() }}
        />
        <SeoJsonLd />
        <HolidayChrome />
        {children}
      </body>
    </html>
  );
}
