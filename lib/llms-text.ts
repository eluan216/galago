import { guides } from "@/lib/guides";
import { indexableRoutes } from "@/lib/public-routes";
import {
  faqs,
  services,
  site,
  siteUrl,
  supportReplyAim,
} from "@/components/seo-content";

function link(path: string, label: string) {
  const href = path === "/" ? `${siteUrl}/` : `${siteUrl}${path}`;
  return `[${label}](${href})`;
}

const labels: Record<string, string> = {
  "/": "Home",
  "/about": "About Galago",
  "/contact": "Contact support",
  "/faq": "FAQ",
  "/legal": "Policies, terms and refunds",
  "/auth/signin": "Sign in",
  "/auth/signup": "Create an account",
  "/hold-and-release": "How refunds work (hold and release)",
  "/pay-bills-with-usdt": "Pay Nigerian bills with USDT",
  "/airtime-data-bills": "Nigerian airtime, data and bills",
  "/airtime-data-bills/mtn": "MTN airtime and data",
  "/airtime-data-bills/airtel": "Airtel airtime and data",
  "/airtime-data-bills/glo": "Glo airtime and data",
  "/airtime-data-bills/9mobile": "9mobile airtime and data",
  "/airtime-data-bills/electricity": "Pay electricity bills",
  "/airtime-data-bills/cable-tv": "Pay cable TV",
};

export function buildLlmsText() {
  const guideByPath = new Map(guides.map((guide) => [guide.path, guide]));
  const pageLines = indexableRoutes().map((route) => {
    const guide = guideByPath.get(route.path);
    const label = labels[route.path] || guide?.h1 || route.path;
    const detail = guide ? `: ${guide.description}` : "";
    return `- ${link(route.path, label)}${detail}`;
  });

  const lines = [
    `# ${site.name}`,
    "",
    `> ${site.description}`,
    "",
    `${site.name} is a naira wallet for Nigeria. Fund with Paystack or USDT on TRC20, then pay for airtime, data, electricity, cable TV and education products the catalogue lists.`,
    "",
    "Hold and release: marketplace orders reserve naira until delivery is confirmed. A confirmed failure releases the reserve automatically. Airtime, data and bills debit the wallet at purchase and are refunded automatically when the provider confirms the purchase failed. A pending result is not a refund.",
    "",
    "Travel eSIM purchases are coming soon and stay off until the provider approves Galago.",
    "",
    "## Services",
    ...services.map(
      (service) => `- [${service.name}](${siteUrl}/): ${service.description}`
    ),
    "",
    "## Key facts",
    `- Country served: ${site.country}`,
    `- Wallet currency: ${site.currency}`,
    "- Funding: Paystack in naira (card, bank transfer, USSD, from ₦100), and USDT on TRC20 by default. Crypto invoices are priced in US dollars with a $10 minimum and credit naira after confirmation.",
    "- Markup: airtime, data and bills are the provider cost plus 10%. The confirmed total is the wallet debit and the amount returned on a confirmed failure.",
    `- ${supportReplyAim}`,
    `- Support email: [${site.supportEmail}](mailto:${site.supportEmail})`,
    `- Contact form: ${link("/contact", "Contact Galago")}`,
    "",
    "## Pages",
    ...pageLines,
    "",
    "## FAQ",
    ...faqs.map((faq) => `- Q: ${faq.question}\n  A: ${faq.answer}`),
    "",
    `Last updated: ${site.updated}`,
    "",
  ];

  return lines.join("\n");
}
