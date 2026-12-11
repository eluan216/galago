/**
 * Galago Middleware — markdown negotiation for public pages,
 * session cookies, and a fail-closed /dashboard gate.
 */

import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { prefersMarkdown } from "@/lib/markdown-negotiation";
import {
  hasMarkdownAlternate,
  markdownDocumentPath,
  normalizePublicPath,
} from "@/lib/public-routes";

function negotiateMarkdown(request: NextRequest) {
  if (!prefersMarkdown(request.headers.get("accept"))) return null;
  const path = normalizePublicPath(request.nextUrl.pathname);
  if (!hasMarkdownAlternate(path)) return null;
  const target = markdownDocumentPath(path);
  if (!target) return null;
  const url = request.nextUrl.clone();
  url.pathname = target;
  const response = NextResponse.rewrite(url);
  response.headers.set("Vary", "Accept");
  return response;
}

function withMarkdownAlternate(request: NextRequest) {
  const response = NextResponse.next();
  const alternate = markdownDocumentPath(
    normalizePublicPath(request.nextUrl.pathname)
  );
  if (!alternate) return response;
  response.headers.set(
    "Link",
    `<${alternate}>; rel="alternate"; type="text/markdown"`
  );
  response.headers.set("Vary", "Accept");
  return response;
}

export async function middleware(request: NextRequest) {
  const markdown = negotiateMarkdown(request);
  if (markdown) return markdown;

  const path = request.nextUrl.pathname;
  const isDashboard = path.startsWith("/dashboard");
  const isAuth =
    path.startsWith("/auth/signin") || path.startsWith("/auth/signup");

  if (!isDashboard && !isAuth) {
    return withMarkdownAlternate(request);
  }

  let supabaseResponse = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    console.error(
      "[middleware] Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY"
    );
    if (isDashboard) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/auth/signin";
      redirectUrl.searchParams.set("next", request.nextUrl.pathname);
      redirectUrl.searchParams.set("error", "config");
      return NextResponse.redirect(redirectUrl);
    }
    return supabaseResponse;
  }

  try {
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (isDashboard && !user) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/auth/signin";
      redirectUrl.searchParams.set("next", request.nextUrl.pathname);
      return NextResponse.redirect(redirectUrl);
    }

    if (isAuth && user) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/dashboard";
      return NextResponse.redirect(redirectUrl);
    }
  } catch (err) {
    console.error("[middleware] auth check failed:", err);
    if (isDashboard) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/auth/signin";
      redirectUrl.searchParams.set("next", request.nextUrl.pathname);
      redirectUrl.searchParams.set("error", "session");
      return NextResponse.redirect(redirectUrl);
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/",
    "/about",
    "/contact",
    "/faq",
    "/legal",
    "/hold-and-release",
    "/pay-bills-with-usdt",
    "/airtime-data-bills",
    "/airtime-data-bills/:path*",
    "/auth/signin",
    "/auth/signup",
    "/dashboard",
    "/dashboard/:path*",
  ],
};
