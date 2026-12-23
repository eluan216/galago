import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Resend confirmation",
  description: "Request a new Galago signup confirmation email.",
  robots: { index: false, follow: false },
  alternates: { canonical: "/auth/resend-confirmation" },
};

export default function ResendConfirmationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
