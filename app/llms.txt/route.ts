import { faqs, services, site, siteUrl } from "@/components/seo-content";

// Plain-text summary for AI search and answer engines.
export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${site.name}`,
    "",
    `> ${site.description}`,
    "",
    "## Services",
    ...services.map((s) => `- ${s.name}: ${s.description}`),
    "",
    "## Key facts",
    `- Country served: ${site.country}`,
    `- Wallet currency: ${site.currency}`,
    "- Funding: Paystack in naira, and USDT on the TRC20 network where available.",
    "- Orders follow the connected provider status. A confirmed failure follows that service's refund or release workflow.",
    `- Support email: ${site.supportEmail}`,
    `- Create an account: ${siteUrl}/auth/signup`,
    "",
    "## Pages",
    `- Home: ${siteUrl}/`,
    `- Policies, terms and refunds: ${siteUrl}/legal`,
    `- Sign in: ${siteUrl}/auth/signin`,
    `- Sign up: ${siteUrl}/auth/signup`,
    "",
    "## FAQ",
    ...faqs.map((f) => `- Q: ${f.question}\n  A: ${f.answer}`),
    "",
    `Last updated: ${site.updated}`,
    "",
  ];

  return new Response(lines.join("\n"), {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
