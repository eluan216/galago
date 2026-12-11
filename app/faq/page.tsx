import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { PublicPage } from "@/components/PublicSite";
import { faqs, siteUrl } from "@/components/seo-content";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "Answers on Galago wallet funding with Paystack and USDT, Nigerian airtime and bills, hold-and-release refunds, the 10% markup, and support.",
  alternates: { canonical: "/faq" },
  openGraph: {
    type: "article",
    url: "/faq",
    title: "Galago FAQ",
    description:
      "Funding, airtime and bills, refunds, fees and support for the Galago naira wallet.",
  },
};

export default function FaqPage() {
  return (
    <PublicPage
      eyebrow="FAQ"
      title="Good to know"
      lede="How funding, airtime, bills, refunds, fees and support work on Galago today."
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          "@id": `${siteUrl}/faq#faq`,
          url: `${siteUrl}/faq`,
          inLanguage: "en-NG",
          mainEntity: faqs.map((faq) => ({
            "@type": "Question",
            name: faq.question,
            acceptedAnswer: { "@type": "Answer", text: faq.answer },
          })),
        }}
      />
      <div className="space-y-4">
        <p className="m-0 text-[16px] leading-relaxed">
          Longer guides:{" "}
          <Link className="font-bold text-[var(--bl)] underline" href="/hold-and-release">
            how refunds work
          </Link>
          ,{" "}
          <Link className="font-bold text-[var(--bl)] underline" href="/pay-bills-with-usdt">
            paying bills with USDT
          </Link>
          , and{" "}
          <Link className="font-bold text-[var(--bl)] underline" href="/airtime-data-bills">
            airtime, data and bills
          </Link>
          .
        </p>
        {faqs.map((faq) => (
          <details key={faq.question} className="rounded-2xl bg-white p-5">
            <summary className="cursor-pointer font-black">{faq.question}</summary>
            <p className="mb-0 mt-3 leading-relaxed">{faq.answer}</p>
          </details>
        ))}
      </div>
    </PublicPage>
  );
}
