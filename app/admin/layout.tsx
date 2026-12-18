import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GalagoMark } from "@/components/logo";
import { requireDashboardAdmin } from "@/lib/security/admin-session";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireDashboardAdmin();
  if (!session.ok && session.status === 401) {
    redirect("/auth/signin?next=/admin");
  }
  if (!session.ok) {
    return (
      <main className="min-h-screen grid place-items-center p-6 bg-[var(--night)] text-white">
        <div className="glass-panel max-w-md p-7 text-center">
          <h1 className="text-xl font-black uppercase">Admin access required</h1>
          <p className="text-white/70 text-sm mt-3">
            This area is limited to Galago operators.
          </p>
          <Link href="/dashboard" className="inline-block mt-5 text-[var(--li)] font-semibold">
            Back to dashboard
          </Link>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--night)] text-white">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[var(--night)]/90 backdrop-blur px-4 sm:px-6 py-3">
        <div className="max-w-[1120px] mx-auto flex items-center gap-3">
          <Link href="/admin" className="inline-flex items-center gap-2 font-black uppercase tracking-tight">
            <GalagoMark className="w-7 h-7" />
            Admin
          </Link>
          <div className="flex-1" />
          <Link href="/dashboard" className="text-sm text-white/70 hover:text-white">
            Dashboard
          </Link>
        </div>
      </header>
      <main className="max-w-[1120px] mx-auto px-4 sm:px-6 py-6">{children}</main>
    </div>
  );
}
