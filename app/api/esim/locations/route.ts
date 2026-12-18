import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getLocations } from "@/lib/esimaccess";
import { isEsimAccessConfigured } from "@/lib/ops/vendor-status";

export const runtime = "nodejs";

export async function GET() {
  try {
    const {
      data: { user },
    } = await (await createClient()).auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!isEsimAccessConfigured()) {
      return NextResponse.json(
        {
          locations: [],
          purchases_enabled: false,
          error: "eSIM destinations are unavailable until eSIM Access is configured.",
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      locations: await getLocations(),
      purchases_enabled: process.env.ESIM_ACCESS_PURCHASES_ENABLED === "true",
    });
  } catch (error) {
    console.error("eSIM locations error:", error);
    return NextResponse.json(
      { error: "Could not load destinations" },
      { status: 502 }
    );
  }
}
