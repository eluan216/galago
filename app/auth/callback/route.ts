import {
  authCallbackFailurePath,
  authCallbackHasProviderError,
  authCallbackNextPath,
  completeAuthCallback,
  readAuthCallbackInput,
} from "@/lib/auth/email";
import { requestOrigin } from "@/lib/auth/origin";
import { createRouteClient } from "@/lib/supabase/route";
import { NextResponse, type NextRequest } from "next/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const input = readAuthCallbackInput(searchParams);
  const origin = requestOrigin(request);
  const nextPath = authCallbackNextPath(input);
  const failurePath = authCallbackFailurePath(input);

  if (authCallbackHasProviderError(input)) {
    return NextResponse.redirect(`${origin}${failurePath}`);
  }

  // Successful link-based sign-ins (Google OAuth, magic link, email confirm)
  // land with ?launch=1 so the dashboard plays the sign-in launch once.
  const launchPath = nextPath.startsWith("/dashboard")
    ? `${nextPath}${nextPath.includes("?") ? "&" : "?"}launch=1`
    : nextPath;
  const res = NextResponse.redirect(`${origin}${launchPath}`);
  try {
    const supabase = createRouteClient(request as NextRequest, res);
    const ok = await completeAuthCallback(supabase, input);
    if (!ok) {
      return NextResponse.redirect(`${origin}${failurePath}`);
    }
    return res;
  } catch {
    return NextResponse.redirect(`${origin}${failurePath}`);
  }
}
