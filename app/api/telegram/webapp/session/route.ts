import { NextRequest } from "next/server";
import { logServerError } from "@/lib/security/http";
import {
  authorizeWebApp,
  readJsonBody,
  webAppJson,
  webAppPublicLinks,
} from "@/lib/telegram/webapp-session";
import { readInitData } from "@/lib/telegram/webapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type OrderRow = {
  id: string;
  status: string;
  quantity: number;
  amount_kobo: number;
  created_at: string;
  offer_id: string | null;
};

export async function POST(request: NextRequest) {
  const body = await readJsonBody(request);
  const auth = await authorizeWebApp(request, readInitData(body));
  if (!auth.ok) return auth.response;
  if (!auth.account) {
    return webAppJson({
      ok: true,
      linked: false,
      ...webAppPublicLinks(),
    });
  }

  try {
    const [walletResult, orderResult] = await Promise.all([
      auth.admin
        .from("wallets")
        .select("balance_kobo")
        .eq("user_id", auth.account.user_id)
        .maybeSingle(),
      auth.admin
        .from("orders")
        .select("id, status, quantity, amount_kobo, created_at, offer_id")
        .eq("user_id", auth.account.user_id)
        .order("created_at", { ascending: false })
        .limit(15),
    ]);
    if (walletResult.error) throw new Error(walletResult.error.message);
    if (orderResult.error) throw new Error(orderResult.error.message);

    const orders = (orderResult.data || []) as OrderRow[];
    const offerIds = [...new Set(orders.map((order) => order.offer_id).filter(Boolean))] as string[];
    const names = new Map<string, string>();
    if (offerIds.length) {
      const { data, error } = await auth.admin
        .from("offers")
        .select("id, name")
        .in("id", offerIds);
      if (error) throw new Error(error.message);
      for (const offer of data || []) names.set(String(offer.id), String(offer.name));
    }

    return webAppJson({
      ok: true,
      linked: true,
      username: auth.account.username || auth.user.username,
      balance_kobo: Number(walletResult.data?.balance_kobo) || 0,
      orders: orders.map((order) => ({
        id: order.id,
        status: order.status,
        quantity: order.quantity,
        amount_kobo: order.amount_kobo,
        created_at: order.created_at,
        offer_name: order.offer_id ? names.get(order.offer_id) || null : null,
      })),
      ...webAppPublicLinks(),
    });
  } catch (error) {
    logServerError("telegram_webapp_session", error);
    return webAppJson({ error: "Could not load your Galago wallet" }, 500);
  }
}
