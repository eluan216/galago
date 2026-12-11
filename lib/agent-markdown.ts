import { guideMarkdown, guides } from "@/lib/guides";
import { hasMarkdownAlternate, normalizePublicPath } from "@/lib/public-routes";
import {
  faqs,
  featuredFaqs,
  services,
  site,
  siteUrl,
  supportReplyAim,
} from "@/components/seo-content";

function absolute(path: string) {
  return path === "/" ? siteUrl : `${siteUrl}${path}`;
}

function homeMarkdown() {
  const lines = [
    `# ${site.name}`,
    "",
    `Source: [${site.name}](${siteUrl}/)`,
    "",
    site.description,
    "",
    `${site.name} is a naira wallet for Nigeria. Fund it with Paystack or USDT on TRC20, then pay for airtime, mobile data, electricity, cable TV and education products the catalogue lists. Marketplace orders hold funds until delivery is confirmed and release them if the provider confirms a failure. Confirmed failed bills are refunded to the wallet.`,
    "",
    "Travel eSIM purchases are coming soon and stay switched off until the provider approves Galago.",
    "",
    "## Services",
    ...services.map((service) => `- **${service.name}.** ${service.description}`),
    "",
    "## Pages",
    `- [About](${absolute("/about")})`,
    `- [Contact](${absolute("/contact")})`,
    `- [FAQ](${absolute("/faq")})`,
    `- [Hold and release](${absolute("/hold-and-release")})`,
    `- [Pay bills with USDT](${absolute("/pay-bills-with-usdt")})`,
    `- [Airtime, data and bills](${absolute("/airtime-data-bills")})`,
    `- [Policies](${absolute("/legal")})`,
    "",
    "## FAQ",
    ...featuredFaqs.flatMap((faq) => [`### ${faq.question}`, "", faq.answer, ""]),
    "",
  ];
  return lines.join("\n").trim() + "\n";
}

function aboutMarkdown() {
  return [
    "# About Galago",
    "",
    `Source: [About Galago](${absolute("/about")})`,
    "",
    "Galago is a Nigeria-focused naira wallet for airtime, mobile data and household bills. You can fund it with Paystack or with USDT on TRC20, then pay providers from one naira balance.",
    "",
    "Marketplace orders use hold and release: funds stay reserved until delivery is confirmed, and a confirmed failure releases them. Airtime, data and bills debit the wallet at purchase and refund it automatically when the provider confirms a failure.",
    "",
    "Travel eSIM purchases are coming soon. They stay off until the eSIM provider approves Galago.",
    "",
    "## Company details",
    "",
    "- Company legal name: [TODO: Founder to fill]",
    "- CAC/RC number: [TODO: Founder to fill]",
    "- Registered office address: [TODO: Founder to fill]",
    "",
    `Support: [${site.supportEmail}](mailto:${site.supportEmail}). ${supportReplyAim}`,
    "",
  ].join("\n");
}

function contactMarkdown() {
  return [
    "# Contact Galago",
    "",
    `Source: [Contact Galago](${absolute("/contact")})`,
    "",
    `Send a support request from the contact form. ${supportReplyAim}`,
    "",
    `If the form is unavailable, email [${site.supportEmail}](mailto:${site.supportEmail}). Include your Galago account email and the transaction reference. Do not send your password, full card number or a provider API key.`,
    "",
    "The form stores the request in Galago's support queue. It does not expose other people's tickets.",
    "",
  ].join("\n");
}

function faqMarkdown() {
  const lines = [
    "# Galago FAQ",
    "",
    `Source: [Galago FAQ](${absolute("/faq")})`,
    "",
    "Funding, airtime and bills, hold and release, fees, and support.",
    "",
  ];
  for (const faq of faqs) {
    lines.push(`## ${faq.question}`, "", faq.answer, "");
  }
  return lines.join("\n").trim() + "\n";
}

function legalMarkdown() {
  return [
    "# Galago policies",
    "",
    `Source: [Policies](${absolute("/legal")})`,
    "",
    "The legal page is the working draft of Galago's privacy policy, terms and conditions, and refund rules.",
    "",
    `- [Privacy policy](${absolute("/legal")}#privacy)`,
    `- [Terms and conditions](${absolute("/legal")}#terms)`,
    `- [Refunds and cancellations](${absolute("/legal")}#refunds)`,
    "",
    "Marketplace orders reserve funds until delivery is confirmed. A confirmed failure releases the hold. Confirmed failed bill purchases are refunded to the naira wallet. Pending results are not treated as failures.",
    "",
    `Questions: [${site.supportEmail}](mailto:${site.supportEmail}) or [the contact form](${absolute("/contact")}).`,
    "",
  ].join("\n");
}

function authMarkdown(path: "/auth/signin" | "/auth/signup") {
  const title = path === "/auth/signin" ? "Sign in" : "Create an account";
  return [
    `# ${title}`,
    "",
    `Source: [${title}](${absolute(path)})`,
    "",
    path === "/auth/signin"
      ? "Sign in to a Galago wallet with email or Google."
      : "Create a Galago wallet with email or Google. The balance stays empty until a Paystack or crypto deposit is confirmed.",
    "",
    `Support: [${site.supportEmail}](mailto:${site.supportEmail}).`,
    "",
  ].join("\n");
}

export function markdownForPath(pathname: string): string | null {
  const path = normalizePublicPath(pathname);
  if (!hasMarkdownAlternate(path)) return null;

  const guide = guides.find((item) => item.path === path);
  if (guide) return guideMarkdown(guide, absolute(guide.path));

  switch (path) {
    case "/":
      return homeMarkdown();
    case "/about":
      return aboutMarkdown();
    case "/contact":
      return contactMarkdown();
    case "/faq":
      return faqMarkdown();
    case "/legal":
      return legalMarkdown();
    case "/auth/signin":
    case "/auth/signup":
      return authMarkdown(path);
    default:
      return null;
  }
}
