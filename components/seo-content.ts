// Single source of truth for SEO / GEO copy and structured data.
// Keep every claim here consistent with the live product.
// Travel eSIM purchases stay described as coming soon unless the public flag is on.

import { featureEsimEnabled } from "@/lib/product-flags";

export const siteUrl =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "https://galagong.com";

export const site = {
  name: "Galago",
  url: siteUrl,
  tagline: "Digital services, one wallet",
  description:
    "Galago is a Nigeria-focused naira wallet for airtime, mobile data and bills. Fund with Paystack or USDT (TRC20). Confirmed failed purchases are refunded to your wallet.",
  country: "Nigeria",
  currency: "NGN",
  supportEmail: "support@galagong.com",
  updated: "2026-12-11",
};

/**
 * Legal identity. Leave these empty until the founder confirms them.
 * JSON-LD omits address and sameAs while they are empty so the site does
 * not publish placeholder postal data.
 * [TODO: Founder to fill] legalName, cacRc, registeredOffice, sameAs.
 */
export const organizationFacts = {
  legalName: null as string | null,
  cacRc: null as string | null,
  registeredOffice: null as null | {
    streetAddress: string;
    addressLocality: string;
    addressRegion: string;
    postalCode: string;
    addressCountry: "NG";
  },
  sameAs: [] as string[],
};

export const supportReplyAim =
  "Galago aims to reply within one business day, Monday to Friday, West Africa Time.";

const esimLive = featureEsimEnabled();

export const services = [
  {
    name: "Airtime and data",
    description:
      "Top up MTN, Airtel, Glo and 9mobile with airtime or a data plan when the provider lists them.",
  },
  {
    name: "Bill payments",
    description:
      "Pay electricity, TV and education services from your naira wallet when the catalogue lists them.",
  },
  {
    name: "Wallet funding",
    description:
      "Add naira with Paystack, or fund with USDT on TRC20. Crypto deposits credit the same naira balance.",
  },
  {
    name: "Hold and release",
    description:
      "Marketplace orders reserve naira until delivery is confirmed. A confirmed failure releases the hold. Confirmed failed bills are refunded to the wallet.",
  },
  {
    name: "Travel eSIMs",
    description: esimLive
      ? "Buy data-only eSIM plans for supported destinations. Prices convert the provider cost with reference exchange rates plus a 10% markup."
      : "Travel eSIM plans are coming soon. Purchases stay off until the provider approves Galago, so the wallet cannot be charged for an eSIM yet.",
  },
];

export type Faq = { question: string; answer: string; featured?: boolean };

export const faqs: Faq[] = [
  {
    question: "What is Galago?",
    answer:
      "Galago is a Nigerian naira wallet at galagong.com. You fund it with Paystack or USDT, then pay for airtime, mobile data and bills, and follow each transaction in the same account. Marketplace orders can hold funds until delivery is confirmed.",
    featured: true,
  },
  {
    question: "Which country does Galago work in?",
    answer:
      "Galago works in Nigeria. The wallet is denominated in Nigerian naira (NGN). Currency conversions shown on screen are for reference only and do not change the naira balance.",
    featured: true,
  },
  {
    question: "How do I fund my wallet with Paystack?",
    answer:
      "Open the wallet and choose Fund with Naira. Paystack accepts card, bank transfer and USSD. The minimum is ₦100. The balance increases after Paystack confirms the payment. A cancelled payment is not credited.",
    featured: true,
  },
  {
    question: "How do I fund my wallet with USDT on TRC20?",
    answer:
      "Open the wallet, choose Fund with crypto, and pay the invoice with USDT on TRC20 unless you deliberately pick another network. The minimum is $10. Galago prices the invoice in US dollars and credits naira at the dollar-to-naira rate configured for that deposit, after the crypto processor confirms payment.",
    featured: true,
  },
  {
    question: "What can I pay for with Galago?",
    answer: esimLive
      ? "You can buy airtime and mobile data, pay electricity, TV and education bills that the catalogue lists, and buy travel eSIM plans where purchases are enabled."
      : "You can buy airtime and mobile data, and pay electricity, TV and education bills that the catalogue lists. Travel eSIM purchases are coming soon and are switched off until provider approval.",
    featured: true,
  },
  {
    question: "Which mobile networks are supported?",
    answer:
      "Airtime and data cover MTN, Airtel, Glo and 9mobile when those products appear in your Bills catalogue. If a plan is missing, the provider is not selling it through Galago at that moment.",
    featured: true,
  },
  {
    question: "How does hold and release work?",
    answer:
      "Marketplace orders reserve the naira when you place them. A confirmed delivery settles the reserve. A confirmed failure releases it back to your available balance. You do not send a separate refund request for a failure the provider has already confirmed.",
    featured: true,
  },
  {
    question: "What if airtime, data or a bill fails?",
    answer:
      "Those purchases debit the wallet when you submit them. If the provider confirms the purchase failed, Galago refunds that naira amount automatically. If the result is pending or unknown, the transaction stays pending. Do not submit it again until the status is resolved.",
    featured: true,
  },
  {
    question: "What fees or markup does Galago charge?",
    answer:
      "Airtime, data and bills are priced at the provider cost plus 10%. The dashboard total is the wallet debit, and it is the amount returned on a confirmed failure. eSIM prices, when purchases are enabled, use reference exchange rates plus a 10% markup. Paystack and the crypto processor may charge their own fees. Deposits credit the naira amount the payment provider confirms.",
    featured: true,
  },
  {
    question: "How long does support take?",
    answer: `${supportReplyAim} Use the contact form or email support@galagong.com with your account email and the transaction reference. Never send your password, full card number or a provider API key.`,
    featured: true,
  },
  {
    question: "Are travel eSIMs available?",
    answer: esimLive
      ? "Travel eSIM purchases are enabled. Prices include a 10% markup on the converted provider cost. Cancellation depends on the provider confirming the profile is unused and eligible."
      : "Travel eSIMs are coming soon. The purchase flow is switched off until the eSIM provider approves Galago, and opening the page cannot charge your wallet.",
    featured: true,
  },
  {
    question: "Can I use Galago on my phone?",
    answer:
      "Yes. Galago runs in a mobile browser, so you can sign in from your phone. The home page also shows a QR code that opens the signup page.",
    featured: true,
  },
  {
    question: "Does a pending transaction refund automatically?",
    answer:
      "No. Pending means the provider outcome is not confirmed. Galago does not refund an uncertain result. Check status in the dashboard, and contact support with the reference if it stays unresolved.",
  },
  {
    question: "Is my balance still naira if I pay with USDT?",
    answer:
      "Yes. USDT funds the wallet. The stored balance is naira. A failed bill refunds naira, not a new USDT transfer.",
  },
  {
    question: "Who do I contact for support?",
    answer:
      "Use galagong.com/contact or email support@galagong.com with your Galago account email and the transaction or order reference. Never send your password, full card details or provider API keys.",
  },
];

export const featuredFaqs = faqs.filter((faq) => faq.featured);
