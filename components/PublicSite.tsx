import type { ReactNode } from "react";
import Link from "next/link";
import { GalagoWordmark } from "@/components/logo";
import { site } from "@/components/seo-content";

const exploreLinks = [
  { href: "/airtime-data-bills", label: "Airtime & bills" },
  { href: "/pay-bills-with-usdt", label: "Pay with USDT" },
  { href: "/hold-and-release", label: "Refunds" },
  { href: "/about", label: "About" },
  { href: "/faq", label: "FAQ" },
  { href: "/contact", label: "Contact" },
] as const;

function NavLinks({ className }: { className: string }) {
  return (
    <div className={className}>
      {exploreLinks.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="text-white hover:text-[var(--li)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--li)] rounded-sm"
        >
          {item.label}
        </Link>
      ))}
    </div>
  );
}

export function PublicHeader() {
  return (
    <header className="bg-[var(--bl)] text-white">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-[var(--li)] focus:px-4 focus:py-2 focus:text-[var(--ink)]"
      >
        Skip to content
      </a>
      <nav
        className="max-w-[1100px] mx-auto px-4 sm:px-6 py-3 flex items-center gap-2 sm:gap-4"
        aria-label="Primary"
      >
        <Link href="/" className="shrink-0" aria-label="Galago home">
          <GalagoWordmark />
        </Link>
        <NavLinks className="hidden xl:flex flex-1 items-center gap-4 text-[12px] font-bold uppercase tracking-[0.05em]" />
        <div className="flex-1 xl:hidden" />
        <details className="xl:hidden relative">
          <summary className="cursor-pointer list-none whitespace-nowrap text-[12px] font-bold uppercase tracking-[0.06em] text-white rounded-full border border-white/40 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--li)]">
            Menu
          </summary>
          <div className="absolute right-0 z-30 mt-2 w-56 rounded-2xl bg-[var(--ink)] p-3 shadow-xl flex flex-col gap-2 text-[13px] font-bold">
            {exploreLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-lg px-2 py-1.5 text-white hover:bg-white/10 hover:text-[var(--li)]"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/auth/signin"
              className="rounded-lg px-2 py-1.5 text-white hover:bg-white/10 hover:text-[var(--li)] sm:hidden"
            >
              Sign in
            </Link>
          </div>
        </details>
        <Link
          href="/auth/signin"
          className="hidden sm:inline whitespace-nowrap text-[12px] font-bold uppercase tracking-[0.06em] text-white hover:text-[var(--li)]"
        >
          Sign in
        </Link>
        <Link href="/auth/signup" className="btn-galago btn-galago-sm">
          Open wallet
        </Link>
      </nav>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="bg-[var(--ink)] text-[#f3f1ff] py-8 text-sm">
      <div className="max-w-[1100px] mx-auto px-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 pb-8">
          <div className="col-span-2 md:col-span-1">
            <p className="text-white font-black uppercase tracking-wide mb-2">
              Galago
            </p>
            <p className="m-0 max-w-[240px] text-[#f7f5ff]">
              Naira wallet for airtime, data and bills. Failed provider
              purchases come back to the wallet.
            </p>
          </div>
          <nav aria-label="Explore" className="flex flex-col items-start gap-2">
            <h2 className="text-white font-bold mb-1">Explore</h2>
            <Link href="/airtime-data-bills" className="underline decoration-white/40 underline-offset-2 hover:text-[var(--li)] hover:decoration-[var(--li)]">
              Airtime, data and bills
            </Link>
            <Link href="/pay-bills-with-usdt" className="underline decoration-white/40 underline-offset-2 hover:text-[var(--li)] hover:decoration-[var(--li)]">
              Pay bills with USDT
            </Link>
            <Link href="/hold-and-release" className="underline decoration-white/40 underline-offset-2 hover:text-[var(--li)] hover:decoration-[var(--li)]">
              How refunds work
            </Link>
          </nav>
          <nav aria-label="Company" className="flex flex-col items-start gap-2">
            <h2 className="text-white font-bold mb-1">Company</h2>
            <Link href="/about" className="underline decoration-white/40 underline-offset-2 hover:text-[var(--li)] hover:decoration-[var(--li)]">
              About
            </Link>
            <Link href="/faq" className="underline decoration-white/40 underline-offset-2 hover:text-[var(--li)] hover:decoration-[var(--li)]">
              FAQ
            </Link>
            <Link href="/contact" className="underline decoration-white/40 underline-offset-2 hover:text-[var(--li)] hover:decoration-[var(--li)]">
              Contact
            </Link>
            <a
              href={`mailto:${site.supportEmail}`}
              className="underline decoration-white/40 underline-offset-2 hover:text-[var(--li)] hover:decoration-[var(--li)]"
            >
              {site.supportEmail}
            </a>
          </nav>
          <nav aria-label="Account and policies" className="flex flex-col items-start gap-2">
            <h2 className="text-white font-bold mb-1">Account</h2>
            <Link href="/auth/signin" className="underline decoration-white/40 underline-offset-2 hover:text-[var(--li)] hover:decoration-[var(--li)]">
              Sign in
            </Link>
            <Link href="/auth/signup" className="underline decoration-white/40 underline-offset-2 hover:text-[var(--li)] hover:decoration-[var(--li)]">
              Create account
            </Link>
            <Link href="/legal#privacy" className="underline decoration-white/40 underline-offset-2 hover:text-[var(--li)] hover:decoration-[var(--li)]">
              Privacy policy
            </Link>
            <Link href="/legal#terms" className="underline decoration-white/40 underline-offset-2 hover:text-[var(--li)] hover:decoration-[var(--li)]">
              Terms
            </Link>
            <Link href="/legal#refunds" className="underline decoration-white/40 underline-offset-2 hover:text-[var(--li)] hover:decoration-[var(--li)]">
              Refunds
            </Link>
          </nav>
        </div>
        <div className="border-t border-white/25 pt-5 flex flex-wrap justify-between gap-3 text-[#f7f5ff]">
          <span>© {new Date().getFullYear()} Galago</span>
          <span>Operating in Nigeria</span>
        </div>
      </div>
    </footer>
  );
}

export function PublicPage({
  eyebrow,
  title,
  lede,
  children,
}: {
  eyebrow: string;
  title: string;
  lede: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[var(--of)] text-[var(--ink)]">
      <PublicHeader />
      <main id="content">
        <header className="bg-[var(--bl)] text-white">
          <div className="max-w-[860px] mx-auto px-6 pt-8 pb-14">
            <p className="text-[var(--li)] font-black uppercase tracking-[0.14em] text-[12px]">
              {eyebrow}
            </p>
            <h1 className="mt-3 font-black uppercase tracking-tight leading-[0.95] text-[clamp(40px,6vw,68px)]">
              {title}
            </h1>
            <p className="mt-4 max-w-[40rem] text-white text-[17px] leading-relaxed">
              {lede}
            </p>
          </div>
        </header>
        <div className="max-w-[860px] mx-auto px-6 py-12">{children}</div>
      </main>
      <PublicFooter />
    </div>
  );
}
