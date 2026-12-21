/**
 * Boolean vendor configuration for the admin dashboard.
 * Never returns secret values.
 */

export type VendorFlag = {
  id: string;
  label: string;
  configured: boolean;
  notes: string;
};

function envTrim(name: string): string | undefined {
  const raw = process.env[name];
  if (raw == null) return undefined;
  const trimmed = raw.trim();
  return trimmed === "" ? undefined : trimmed;
}

function smmEnabledFlag(): boolean {
  return (envTrim("SMM24H_ENABLED") ?? envTrim("OWLET_ENABLED")) === "true";
}

function present(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

export function vendorConfigurationStatus(): VendorFlag[] {
  const vtpassReady =
    present("VTPASS_API_KEY") &&
    present("VTPASS_PUBLIC_KEY") &&
    present("VTPASS_SECRET_KEY");
  const vtpassLive = process.env.VTPASS_ENVIRONMENT === "live";
  const smmKey = present("SMM24H_API_KEY");
  const enabledFlag = smmEnabledFlag();
  const smmReady = enabledFlag && (smmKey || present("OWLET_API_KEY"));
  const esimPurchases = process.env.ESIM_ACCESS_PURCHASES_ENABLED === "true";

  return [
    {
      id: "supabase",
      label: "Supabase",
      configured:
        present("NEXT_PUBLIC_SUPABASE_URL") &&
        present("NEXT_PUBLIC_SUPABASE_ANON_KEY") &&
        present("SUPABASE_SERVICE_ROLE_KEY"),
      notes: "Auth, wallet, and ledger",
    },
    {
      id: "paystack",
      label: "Paystack fiat deposits",
      configured: present("PAYSTACK_SECRET_KEY"),
      notes: "Requires PAYSTACK_SECRET_KEY",
    },
    {
      id: "nowpayments",
      label: "NOWPayments crypto deposits",
      configured: present("NOWPAYMENTS_API_KEY") && present("NOWPAYMENTS_IPN_SECRET"),
      notes: "Requires NOWPAYMENTS_API_KEY and NOWPAYMENTS_IPN_SECRET",
    },
    {
      id: "vtpass",
      label: "VTpass bills",
      configured: vtpassReady,
      notes: vtpassLive
        ? "Live mode"
        : "Sandbox or unset; production purchases stay blocked until live",
    },
    {
      id: "esim",
      label: "eSIM Access",
      configured: present("ESIM_ACCESS_CODE"),
      notes: esimPurchases
        ? "Purchases enabled"
        : "Catalogue can load; purchases stay disabled until ESIM_ACCESS_PURCHASES_ENABLED=true",
    },
    {
      // id kept as "owlet" for admin view compatibility.
      id: "owlet",
      label: smmKey
        ? "smm24h.com marketplace fulfilment (USD)"
        : "Marketplace fulfilment (legacy key until SMM24H_API_KEY is set)",
      configured: smmReady,
      notes:
        "Requires SMM24H_API_KEY (or legacy OWLET_API_KEY) and SMM24H_ENABLED=true (or legacy OWLET_ENABLED=true)",
    },
    {
      id: "telegram",
      label: "Telegram bot",
      configured: present("TELEGRAM_BOT_TOKEN") && present("TELEGRAM_WEBHOOK_SECRET"),
      notes: "Requires TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET",
    },
    {
      id: "cron",
      label: "Order sync cron",
      configured: present("CRON_SECRET"),
      notes: "Requires CRON_SECRET",
    },
    {
      id: "admin",
      label: "Admin dashboard",
      configured: present("ADMIN_USER_IDS"),
      notes: "Requires at least one ADMIN_USER_IDS value",
    },
  ];
}

export function isPaystackConfigured(): boolean {
  return present("PAYSTACK_SECRET_KEY");
}

export function isNowPaymentsConfigured(): boolean {
  return present("NOWPAYMENTS_API_KEY") && present("NOWPAYMENTS_IPN_SECRET");
}

export function isVtpassConfigured(): boolean {
  return (
    present("VTPASS_API_KEY") &&
    present("VTPASS_PUBLIC_KEY") &&
    present("VTPASS_SECRET_KEY")
  );
}

export function isEsimAccessConfigured(): boolean {
  return present("ESIM_ACCESS_CODE");
}
