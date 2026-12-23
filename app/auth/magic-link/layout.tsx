import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Email sign-in link",
  description: "Request a one-time Galago sign-in link for an existing account.",
  robots: { index: false, follow: false },
  alternates: { canonical: "/auth/magic-link" },
};

export default function MagicLinkLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
