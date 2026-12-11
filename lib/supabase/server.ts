/**
 * Server-side Supabase client
 * --------------------------
 * Use this inside Server Components, Route Handlers, and Server Actions.
 * It reads/writes auth cookies so the session stays in sync on the server.
 */

import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("Supabase is not configured");
  }

  return createServerClient(
    url,
    anonKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        // Next.js may throw if we try to set cookies from a pure Server Component.
        // Route Handlers / Server Actions can set them; we swallow the error otherwise.
        setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from a Server Component that cannot set cookies — safe to ignore
          }
        },
      },
    }
  );
}
