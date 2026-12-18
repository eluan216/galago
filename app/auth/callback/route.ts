import {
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

  if (authCallbackHasProviderError(input)) {
    return NextResponse.redirect(`${origin}/auth/signin?error=auth`);
  }

  const res = NextResponse.redirect(`${origin}${nextPath}`);
  try {
    const supabase = createRouteClient(request as NextRequest, res);
    const ok = await completeAuthCallback(supabase, input);
    if (!ok) {
      return NextResponse.redirect(`${origin}/auth/signin?error=auth`);
    }
    return res;
  } catch {
    return NextResponse.redirect(`${origin}/auth/signin?error=auth`);
  }
}
