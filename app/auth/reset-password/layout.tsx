import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Set password",
  description: "Choose a password for your Galago account after a recovery or invite link.",
  robots: { index: false, follow: false },
  alternates: { canonical: "/auth/reset-password" },
};

export default function ResetPasswordLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
