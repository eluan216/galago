/** GET /api/providers/owlet/balance — admin only (operator wallet). */

import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  activeProviderId,
  isOwletEnabled,
  owletBalance,
} from "@/lib/providers/owlet";
import { fixedUsdNgnRate, getUsdNgnRate } from "@/lib/marketplace/fx";
import {
  evaluateProviderBalance,
  lowBalanceThresholdNgn,
  lowBalanceThresholdUsd,
} from "@/lib/ops/provider-balance";
import { requireAdminRequest } from "@/lib/security/admin-session";
import { apiError, logServerError } from "@/lib/security/http";
import { NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (
      !(await requireAdminRequest({
        userId: user?.id,
        adminSecretHeader: req.headers.get("x-galago-admin-secret"),
      }))
    ) {
      return apiError(403, "Forbidden");
    }

    if (!isOwletEnabled()) {
      return apiError(503, "Fulfilment provider not enabled");
    }
    const bal = await owletBalance();
    const balance = Number(bal.balance);
    const fx = await getUsdNgnRate().catch(() => ({ rate: fixedUsdNgnRate() }));
    const check = evaluateProviderBalance({
      balance: Number.isFinite(balance) ? balance : 0,
      currency: bal.currency,
      fxRate: fx.rate,
      thresholdNgn: lowBalanceThresholdNgn(),
      thresholdUsd: lowBalanceThresholdUsd(),
      assumeUsd: activeProviderId() === "smm24h",
    });
    return NextResponse.json({
      ...bal,
      provider: activeProviderId(),
      balance_usd: check.balanceUsd,
      balance_ngn: check.balanceNgn,
      fx_rate: check.fxRate,
      low: Number.isFinite(balance) ? check.low : null,
      alert_threshold: check.threshold,
    });
  } catch (err) {
    logServerError("owlet_balance", err);
    return apiError(502, "Balance check failed");
  }
}
