import { guides } from "@/lib/guides";

export type PublicRoute = {
  path: string;
  priority: number;
  changeFrequency: "weekly" | "monthly";
};

const staticRoutes: PublicRoute[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/airtime-data-bills", priority: 0.9, changeFrequency: "weekly" },
  { path: "/pay-bills-with-usdt", priority: 0.9, changeFrequency: "weekly" },
  { path: "/hold-and-release", priority: 0.8, changeFrequency: "monthly" },
  { path: "/faq", priority: 0.6, changeFrequency: "monthly" },
  { path: "/about", priority: 0.6, changeFrequency: "monthly" },
  { path: "/contact", priority: 0.6, changeFrequency: "monthly" },
  { path: "/legal", priority: 0.5, changeFrequency: "monthly" },
  { path: "/auth/signup", priority: 0.5, changeFrequency: "monthly" },
  { path: "/auth/signin", priority: 0.4, changeFrequency: "monthly" },
];

/** Paths search engines should list. Guide paths replace the matching static rows. */
export function indexableRoutes(): PublicRoute[] {
  const guidePaths = new Set(guides.map((guide) => guide.path));
  const routes = staticRoutes.filter((route) => !guidePaths.has(route.path));
  for (const guide of guides) {
    routes.push({
      path: guide.path,
      priority: guide.priority,
      changeFrequency: guide.changeFrequency,
    });
  }
  return routes.sort((a, b) => a.path.localeCompare(b.path));
}

export function normalizePublicPath(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

/** Markdown document path for a public HTML path, or null when there is no alternate. */
export function markdownDocumentPath(pathname: string): string | null {
  const path = normalizePublicPath(pathname);
  if (!hasMarkdownAlternate(path)) return null;
  return path === "/" ? "/md" : `/md${path}`;
}

export function hasMarkdownAlternate(pathname: string): boolean {
  const path = normalizePublicPath(pathname);
  if (path === "/") return true;
  return indexableRoutes().some((route) => route.path === path);
}
