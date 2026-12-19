import type { SupabaseClient } from "@supabase/supabase-js";
import { loadStuckHeldOrders } from "@/lib/ops/stuck-orders";
import { vendorConfigurationStatus } from "@/lib/ops/vendor-status";
import { isAdminUserId } from "@/lib/security/admin";

const LIST_LIMIT = 100;

export async function loadAdminOverview(admin: SupabaseClient) {
  const [
    users,
    wallets,
    recentOrders,
    stuck,
    pendingFiat,
    pendingCrypto,
  ] = await Promise.all([
    admin.from("profiles").select("id", { count: "exact", head: true }),
    admin.from("wallets").select("balance_kobo"),
    admin
      .from("orders")
      .select("id, user_id, status, amount_kobo, provider_order_id, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    loadStuckHeldOrders(admin),
    admin
      .from("fiat_deposits")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    admin
      .from("crypto_deposits")
      .select("id", { count: "exact", head: true })
      .in("status", ["pending", "confirming"]),
  ]);

  const totalBalanceKobo = (wallets.data || []).reduce((sum, row) => {
    const value = Number(row.balance_kobo);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);

  const { data: providerBalance } = await admin
    .from("provider_balance_alerts")
    .select("balance, currency, low, checked_at, note")
    .eq("id", true)
    .maybeSingle();

  return {
    users: users.count ?? 0,
    total_wallet_kobo: totalBalanceKobo,
    recent_orders: recentOrders.data || [],
    stuck_held: stuck,
    pending_fiat_deposits: pendingFiat.count ?? 0,
    pending_crypto_deposits: pendingCrypto.count ?? 0,
    vendors: vendorConfigurationStatus(),
    provider_balance: providerBalance || null,
  };
}

export async function loadAdminOrders(
  admin: SupabaseClient,
  status?: string | null
) {
  let query = admin
    .from("orders")
    .select(
      "id, user_id, status, amount_kobo, held_amount_kobo, quantity, provider_order_id, created_at, updated_at"
    )
    .order("created_at", { ascending: false })
    .limit(LIST_LIMIT);
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data || [];
}

export async function loadAdminDeposits(admin: SupabaseClient) {
  const [fiat, crypto] = await Promise.all([
    admin
      .from("fiat_deposits")
      .select("id, user_id, reference, amount_kobo, status, created_at, confirmed_at")
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT),
    admin
      .from("crypto_deposits")
      .select(
        "id, user_id, network, currency, amount_ngn_kobo, status, created_at, confirmed_at"
      )
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT),
  ]);
  if (fiat.error) throw new Error(fiat.error.message);
  if (crypto.error) throw new Error(crypto.error.message);
  return { fiat: fiat.data || [], crypto: crypto.data || [] };
}

export async function loadAdminUsers(admin: SupabaseClient) {
  const { data: profiles, error } = await admin
    .from("profiles")
    .select("id, email, full_name, role, created_at")
    .order("created_at", { ascending: false })
    .limit(LIST_LIMIT);
  if (error) throw new Error(error.message);

  const ids = (profiles || []).map((row) => row.id);
  const wallets =
    ids.length === 0
      ? { data: [], error: null }
      : await admin.from("wallets").select("user_id, balance_kobo").in("user_id", ids);
  if (wallets.error) throw new Error(wallets.error.message);

  const balanceByUser = new Map(
    (wallets.data || []).map((row) => [String(row.user_id), Number(row.balance_kobo) || 0])
  );

  return (profiles || []).map((profile) => ({
    id: profile.id,
    email: profile.email,
    full_name: profile.full_name,
    created_at: profile.created_at,
    role: typeof profile.role === "string" ? profile.role : "user",
    bootstrap_admin: isAdminUserId(String(profile.id)),
    balance_kobo: balanceByUser.get(String(profile.id)) ?? 0,
  }));
}
