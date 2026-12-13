import type { Metadata, Viewport } from "next";
import "./mini-app.css";

export const metadata: Metadata = {
  title: "Galago",
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#07051f",
};

export default function TelegramAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
