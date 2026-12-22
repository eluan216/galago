"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function DashboardTopNav({
  items,
}: {
  items: { href: string; label: string }[];
}) {
  const pathname = usePathname();
  return (
    <nav
      className="hidden md:flex items-center gap-1 p-1 rounded-full glass-nav ml-2"
      aria-label="Main"
    >
      {items.map(({ href, label }) => {
        const active =
          href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname === href || pathname.startsWith(href + "/");
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className="dash-topnav-link px-3.5 py-2.5 rounded-full text-white/80 hover:text-white hover:bg-white/12 text-[14px] font-semibold"
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Re-runs a short entrance animation whenever the dashboard route changes. */
export function DashboardPageTransition({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="g-page-in">
      {children}
    </div>
  );
}
