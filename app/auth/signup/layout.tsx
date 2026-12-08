import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create account",
  description:
    "Open a Galago wallet in Nigeria. Fund with Naira or crypto and order digital services.",
  robots: { index: true, follow: true },
  alternates: { canonical: "/auth/signup" },
  openGraph: {
    title: "Create your Galago account",
    description:
      "One wallet for Nigerian bills, airtime, and social engagements.",
    url: "/auth/signup",
  },
};

export default function SignUpLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
