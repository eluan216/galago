import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your Galago wallet — Nigeria digital services.",
  robots: { index: false, follow: false },
  alternates: { canonical: "/auth/signin" },
};

export default function SignInLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
