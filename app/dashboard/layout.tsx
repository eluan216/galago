import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { GalagoMark } from "@/components/logo";
import { DashboardLanguageProvider } from "@/components/DashboardLanguageProvider";
import { DashboardMenu } from "@/components/DashboardMenu";
import { DashboardMobileNav } from "@/components/DashboardMobileNav";
import { DashboardAtmosphere } from "@/components/DashboardAtmosphere";
import { GalagoChat } from "@/components/GalagoChat";
import { SignInLaunch, SignInLaunchBoot } from "@/components/SignInLaunch";
import {
  DashboardPageTransition,
  DashboardTopNav,
} from "@/components/DashboardNav";
import { getDashboardLocale } from "@/lib/dashboard-language-server";
import { translate } from "@/lib/dashboard-language";
import { featureVerificationsEnabled } from "@/lib/product-flags";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false, nocache: true },
};

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let supabase;
  try {
    supabase = await createClient();
  } catch {
    return (
      <main className="min-h-screen grid place-items-center p-6 bg-[var(--bl)] text-white">
        <div className="glass-panel max-w-md p-7 text-center">
          <h1 className="text-xl font-black uppercase">Platform setup required</h1>
          <p className="text-white/70 text-sm mt-3">
            Supabase environment variables are missing. Add the values from{" "}
            <code>.env.example</code>, then restart the app.
          </p>
        </div>
      </main>
    );
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth/signin");
  }
  const locale = await getDashboardLocale();

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email")
    .eq("id", user.id)
    .single();

  return (
    <DashboardLanguageProvider locale={locale}>
      <div className="dash-shell min-h-screen flex flex-col text-white">
        <DashboardAtmosphere />
        <SignInLaunchBoot
          firstName={
            profile?.full_name?.trim()
              ? profile.full_name.trim().split(/\s+/)[0]
              : null
          }
        />
        <SignInLaunch
          firstName={
            profile?.full_name?.trim()
              ? profile.full_name.trim().split(/\s+/)[0]
              : null
          }
        />

        <header className="sticky top-0 z-50 px-4 sm:px-6 py-3">
          <div className="max-w-[1080px] mx-auto flex items-center gap-3">
            <Link
              href="/dashboard"
              className="brand-lockup group shrink-0"
              aria-label="Galago dashboard"
            >
              <span className="brand-mark">
                <GalagoMark className="w-[26px] h-[26px]" />
              </span>
              <span className="brand-word hidden sm:inline font-display">
                Galago
              </span>
            </Link>

            <DashboardTopNav
              items={[
                ["/dashboard", "Overview"],
                ["/dashboard/wallet", "Wallet"],
                ["/dashboard/bills", "Bills"],
                ["/dashboard/orders", "Orders"],
                ...(featureVerificationsEnabled()
                  ? ([["/dashboard/verifications", "Numbers"]] as const)
                  : []),
              ].map(([href, label]) => ({ href, label: translate(locale, label) }))}
            />

            <div className="flex-1" />

            <DashboardMenu
              fullName={profile?.full_name || null}
              email={profile?.email || user.email}
            />
          </div>
        </header>

        <main className="relative z-10 flex-1 px-4 sm:px-6 max-w-[1080px] mx-auto w-full pb-[calc(120px+env(safe-area-inset-bottom))] md:pb-14">
          <DashboardPageTransition>{children}</DashboardPageTransition>
        </main>

        <DashboardMobileNav />

        <GalagoChat />
      </div>
    </DashboardLanguageProvider>
  );
}
