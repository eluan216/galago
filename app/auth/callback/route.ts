import { createRouteClient } from "@/lib/supabase/route";
import { NextResponse, type NextRequest } from "next/server";

/** Public origin of the request, honoring Vercel's forwarded headers. */
function originOf(req: Request) {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? "https";
  if (host) return `${proto}://${host}`.replace(/\/+$/, "");
  return new URL(req.url).origin;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const flowId = searchParams.get("sb_flow_id") ?? searchParams.get("flow_id") ?? searchParams.get("flowId");
  const next = searchParams.get("next") ?? "/dashboard";
  const safeNext = next.startsWith("/") ? next : "/dashboard";
  const origin = originOf(request);

  if (searchParams.get("error") || searchParams.get("error_description")) {
    return NextResponse.redirect(`${origin}/auth/signin?error=auth`);
  }

  const res = NextResponse.redirect(`${origin}${safeNext}`);
  const supabase = createRouteClient(request as NextRequest, res);

  let failed = true;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(
      code,
      flowId ? { flowId } : undefined
    );
    if (!error) failed = false;
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as "signup" | "email",
    });
    if (!error) failed = false;
  }

  if (failed) {
    return NextResponse.redirect(`${origin}/auth/signin?error=auth`);
  }
  return res;
}