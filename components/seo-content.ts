// Single source of truth for SEO / GEO copy and structured data.
// Keep every claim here consistent with the live product.

export const siteUrl =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "https://galagong.com";

export const site = {
  name: "Galago",
  url: siteUrl,
  tagline: "Digital services, one wallet",
  description:
    "Galago is a Nigerian digital services wallet. Keep a naira balance, pay for airtime, mobile data, bills and travel eSIM plans, and follow every order from one account.",
  country: "Nigeria",
  currency: "NGN",
  supportEmail: "ogumaeluan@gmail.com",
  updated: "2026-12-10",
};

export const services = [
  {
    name: "Airtime and data",
    description:
      "Top up supported Nigerian mobile networks with airtime or a data plan.",
  },
  {
    name: "Bill payments",
    description:
      "Pay eligible electricity, TV, data and education services from your wallet balance.",
  },
  {
    name: "Travel eSIMs",
    description:
      "Buy data-only eSIM plans for supported destinations. Prices convert the provider cost with reference exchange rates plus a 10% markup.",
  },
  {
    name: "Order tracking",
    description:
      "Follow service requests and transaction status from your Galago account.",
  },
];

export const faqs = [
  {
    question: "What is Galago?",
    answer:
      "Galago is a Nigerian digital services wallet at galagong.com. It holds a naira balance and lets you pay for airtime, mobile data, bills and travel eSIM plans, then follow each order in the same account.",
  },
  {
    question: "Which country does Galago work in?",
    answer:
      "Galago works in Nigeria. The wallet is denominated in Nigerian naira (NGN). Currency conversions shown on screen are for reference only and do not change the naira balance.",
  },
  {
    question: "How do I fund my Galago wallet?",
    answer:
      "Fund the wallet with a method available in your account, such as Paystack for naira or USDT on the TRC20 network where available. Available methods can change, so check the wallet before you deposit.",
  },
  {
    question: "What can I pay for with Galago?",
    answer:
      "You can buy airtime and mobile data, pay eligible electricity, TV, data and education bills, and buy travel eSIM data plans for supported destinations. Availability depends on the provider.",
  },
  {
    question: "Does Galago add a markup to eSIM prices?",
    answer:
      "Yes. eSIM prices convert the provider cost with reference exchange rates and currently apply a 10% markup. Other prices come from the service provider and can change.",
  },
  {
    question: "When are wallet funds used?",
    answer:
      "Your balance remains in your wallet until you choose a service and submit an order. The service determines whether funds are reserved or debited at that point.",
  },
  {
    question: "How long does an order take?",
    answer:
      "Timing varies by product and provider. Follow the status shown in your account for the latest available update.",
  },
  {
    question: "What if a purchase fails?",
    answer:
      "Galago uses the provider result to update the order. Where a purchase is confirmed as failed, any applicable refund or release follows that service's payment workflow.",
  },
  {
    question: "Can I use Galago on my phone?",
    answer:
      "Yes. Galago runs in a mobile browser, so you can sign in from your phone. The home page also shows a QR code that opens the signup page.",
  },
  {
    question: "Who do I contact for support?",
    answer:
      "Email ogumaeluan@gmail.com with your Galago account email and the transaction or order reference. Never send your password, full card details or provider API keys.",
  },
];
