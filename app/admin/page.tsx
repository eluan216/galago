"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Tab = "overview" | "orders" | "deposits" | "users" | "vendors";

type Overview = {
  users: number;
  total_wallet_kobo: number;
  pending_fiat_deposits: number;
  pending_crypto_deposits: number;
  recent_orders: Array<Record<string, unknown>>;
  stuck_held: { count: number; orders: Array<Record<string, unknown>> };
  provider_balance?: {
    balance: number | null;
    currency: string | null;
    low: boolean;
    checked_at: string;
    note: string | null;
  } | null;
};

type OrderRow = {
  id: string;
  user_id: string;
  status: string;
  amount_kobo: number;
  provider_order_id: string | null;
  created_at: string;
};

type UserRow = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: string;
  bootstrap_admin: boolean;
  balance_kobo: number;
};

type VendorFlag = {
  id: string;
  label: string;
  configured: boolean;
  notes: string;
};

function naira(kobo: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
  }).format((Number(kobo) || 0) / 100);
}

const card =
  "bg-white text-[var(--ink)] rounded-[22px] p-5 shadow-[0_10px_30px_rgba(10,5,90,0.15)]";

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>("overview");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [orderFilter, setOrderFilter] = useState("held");
  const [fiat, setFiat] = useState<Array<Record<string, unknown>>>([]);
  const [crypto, setCrypto] = useState<Array<Record<string, unknown>>>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [vendors, setVendors] = useState<VendorFlag[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      if (tab === "overview") {
        const res = await fetch("/api/admin/overview");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not load overview");
        setOverview(data as Overview);
      } else if (tab === "orders") {
        const query = orderFilter ? `?status=${encodeURIComponent(orderFilter)}` : "";
        const res = await fetch(`/api/admin/orders${query}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not load orders");
        setOrders((data.orders || []) as OrderRow[]);
      } else if (tab === "deposits") {
        const res = await fetch("/api/admin/deposits");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not load deposits");
        setFiat(data.fiat || []);
        setCrypto(data.crypto || []);
      } else if (tab === "users") {
        const res = await fetch("/api/admin/users");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not load users");
        setUsers((data.users || []) as UserRow[]);
      } else {
        const res = await fetch("/api/admin/vendors");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not load vendors");
        setVendors((data.vendors || []) as VendorFlag[]);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load admin data");
    }
  }, [orderFilter, tab]);

  useEffect(() => {
    void load();
  }, [load]);

  const tabs = useMemo(
    () =>
      [
        ["overview", "Overview"],
        ["orders", "Orders"],
        ["deposits", "Deposits"],
        ["users", "Users"],
        ["vendors", "Vendors"],
      ] as Array<[Tab, string]>,
    []
  );

  async function releaseOrder(id: string) {
    setBusyId(id);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/orders/${id}/release`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not release order");
      setMessage("Held funds returned to the wallet.");
      await load();
    } catch (releaseError) {
      setError(releaseError instanceof Error ? releaseError.message : "Could not release order");
    } finally {
      setBusyId(null);
    }
  }

  async function changeRole(id: string, role: "admin" | "user") {
    setBusyId(id);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/users/${id}/role`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not update role");
      setMessage(role === "admin" ? "Admin access granted." : "Admin access revoked.");
      await load();
    } catch (roleError) {
      setError(roleError instanceof Error ? roleError.message : "Could not update role");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-black uppercase tracking-tight">Operations</h1>
      <p className="mt-2 text-white/70 text-sm">
        Wallet, order, deposit, and access controls for Galago operators.
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              tab === id ? "bg-[var(--li)] text-[var(--ink)]" : "bg-white/10 text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-rose-500/15 border border-rose-300/30 px-3 py-2 text-sm text-rose-100">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="mt-4 rounded-xl bg-[var(--li)]/15 border border-[var(--li)]/30 px-3 py-2 text-sm">
          {message}
        </p>
      )}

      {tab === "overview" && overview && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className={card}>
            <p className="text-xs uppercase tracking-wide text-[var(--mu)]">Users</p>
            <p className="mt-2 text-2xl font-black">{overview.users}</p>
          </div>
          <div className={card}>
            <p className="text-xs uppercase tracking-wide text-[var(--mu)]">Wallet balances</p>
            <p className="mt-2 text-2xl font-black">{naira(overview.total_wallet_kobo)}</p>
          </div>
          <div className={card}>
            <p className="text-xs uppercase tracking-wide text-[var(--mu)]">Stuck held orders</p>
            <p className="mt-2 text-2xl font-black">{overview.stuck_held.count}</p>
          </div>
          <div className={card}>
            <p className="text-xs uppercase tracking-wide text-[var(--mu)]">Pending deposits</p>
            <p className="mt-2 text-2xl font-black">
              {overview.pending_fiat_deposits + overview.pending_crypto_deposits}
            </p>
          </div>
          <div className={card}>
            <p className="text-xs uppercase tracking-wide text-[var(--mu)]">Provider wallet</p>
            <p className="mt-2 text-2xl font-black">
              {overview.provider_balance?.balance == null
                ? "—"
                : `${overview.provider_balance.balance} ${overview.provider_balance.currency || ""}`}
            </p>
            {overview.provider_balance?.low ? (
              <p className="mt-2 text-sm font-semibold text-rose-700">
                Low provider balance — top up before new orders stall.
              </p>
            ) : (
              <p className="mt-2 text-xs text-[var(--mu)]">
                {overview.provider_balance?.note || "Checked during order sync."}
              </p>
            )}
          </div>
          <div className={`${card} sm:col-span-2 lg:col-span-4 overflow-x-auto`}>
            <h2 className="font-black uppercase text-sm">Recent orders</h2>
            <table className="mt-3 w-full text-left text-sm">
              <thead>
                <tr className="text-[var(--mu)]">
                  <th className="py-2">Order</th>
                  <th>Status</th>
                  <th>Amount</th>
                  <th>Provider ref</th>
                </tr>
              </thead>
              <tbody>
                {overview.recent_orders.map((order) => (
                  <tr key={String(order.id)} className="border-t border-[var(--ink)]/10">
                    <td className="py-2 font-mono text-xs">{String(order.id).slice(0, 8)}</td>
                    <td>{String(order.status)}</td>
                    <td>{naira(Number(order.amount_kobo) || 0)}</td>
                    <td>{String(order.provider_order_id || "—")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "orders" && (
        <div className={`${card} mt-5 overflow-x-auto`}>
          <div className="flex items-center gap-3">
            <h2 className="font-black uppercase text-sm">Orders</h2>
            <select
              value={orderFilter}
              onChange={(e) => setOrderFilter(e.target.value)}
              className="ml-auto rounded-xl border border-[var(--ink)]/15 px-3 py-2 text-sm"
            >
              <option value="">All</option>
              <option value="held">Held</option>
              <option value="processing">Processing</option>
              <option value="partial">Partial</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <table className="mt-3 w-full text-left text-sm">
            <thead>
              <tr className="text-[var(--mu)]">
                <th className="py-2">Order</th>
                <th>User</th>
                <th>Status</th>
                <th>Amount</th>
                <th>Provider ref</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const stuck = order.status === "held" && !order.provider_order_id;
                return (
                  <tr key={order.id} className="border-t border-[var(--ink)]/10">
                    <td className="py-2 font-mono text-xs">{order.id.slice(0, 8)}</td>
                    <td className="font-mono text-xs">{order.user_id.slice(0, 8)}</td>
                    <td>{order.status}</td>
                    <td>{naira(order.amount_kobo)}</td>
                    <td>{order.provider_order_id || "—"}</td>
                    <td>
                      {stuck && (
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void releaseOrder(order.id)}
                          className="text-sm font-semibold text-[var(--bl)]"
                        >
                          Release hold
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === "deposits" && (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className={`${card} overflow-x-auto`}>
            <h2 className="font-black uppercase text-sm">Fiat deposits</h2>
            <table className="mt-3 w-full text-left text-sm">
              <thead>
                <tr className="text-[var(--mu)]">
                  <th className="py-2">Reference</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {fiat.map((row) => (
                  <tr key={String(row.id)} className="border-t border-[var(--ink)]/10">
                    <td className="py-2 font-mono text-xs">{String(row.reference)}</td>
                    <td>{naira(Number(row.amount_kobo) || 0)}</td>
                    <td>{String(row.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={`${card} overflow-x-auto`}>
            <h2 className="font-black uppercase text-sm">Crypto deposits</h2>
            <table className="mt-3 w-full text-left text-sm">
              <thead>
                <tr className="text-[var(--mu)]">
                  <th className="py-2">Network</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {crypto.map((row) => (
                  <tr key={String(row.id)} className="border-t border-[var(--ink)]/10">
                    <td className="py-2">{String(row.network || row.currency || "crypto")}</td>
                    <td>{naira(Number(row.amount_ngn_kobo) || 0)}</td>
                    <td>{String(row.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "users" && (
        <div className={`${card} mt-5 overflow-x-auto`}>
          <h2 className="font-black uppercase text-sm">Users and wallets</h2>
          <table className="mt-3 w-full text-left text-sm">
            <thead>
              <tr className="text-[var(--mu)]">
                <th className="py-2">User</th>
                <th>Role</th>
                <th>Balance</th>
                <th>Access</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-t border-[var(--ink)]/10">
                  <td className="py-2">
                    <div className="font-semibold">{user.full_name || "Unnamed"}</div>
                    <div className="text-xs text-[var(--mu)]">{user.email || user.id}</div>
                  </td>
                  <td>
                    {user.role}
                    {user.bootstrap_admin ? " · bootstrap" : ""}
                  </td>
                  <td>{naira(user.balance_kobo)}</td>
                  <td>
                    {user.role === "admin" || user.bootstrap_admin ? (
                      <button
                        type="button"
                        disabled={busyId === user.id || user.bootstrap_admin}
                        onClick={() => void changeRole(user.id, "user")}
                        className="text-sm font-semibold text-rose-700 disabled:opacity-40"
                      >
                        Revoke admin
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === user.id}
                        onClick={() => void changeRole(user.id, "admin")}
                        className="text-sm font-semibold text-[var(--bl)]"
                      >
                        Make admin
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "vendors" && (
        <div className={`${card} mt-5`}>
          <h2 className="font-black uppercase text-sm">Vendor configuration</h2>
          <ul className="mt-3 space-y-3">
            {vendors.map((vendor) => (
              <li key={vendor.id} className="flex items-start justify-between gap-4 border-t border-[var(--ink)]/10 pt-3">
                <div>
                  <p className="font-semibold">{vendor.label}</p>
                  <p className="text-xs text-[var(--mu)]">{vendor.notes}</p>
                </div>
                <span className={`text-sm font-bold ${vendor.configured ? "text-emerald-700" : "text-rose-700"}`}>
                  {vendor.configured ? "Configured" : "Missing"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
