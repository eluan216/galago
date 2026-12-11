import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { PublicPage } from "@/components/PublicSite";
import { site, siteUrl, supportReplyAim } from "@/components/seo-content";

export const metadata: Metadata = {
  title: "About",
  description:
    "Galago is a Nigeria-focused naira wallet for airtime, data and bills, with Paystack and USDT funding and automatic refunds when a provider confirms a failure.",
  alternates: { canonical: "/about" },
  openGraph: {
    type: "article",
    url: "/about",
    title: "About Galago",
    description:
      "A naira wallet for Nigerian airtime, data and bills, with hold-and-release protection on marketplace orders.",
  },
};

const placeholders = [
  ["Company legal name", "[TODO: Founder to fill]"],
  ["CAC/RC number", "[TODO: Founder to fill]"],
  ["Registered office address", "[TODO: Founder to fill]"],
] as const;

export default function AboutPage() {
  return (
    <PublicPage
      eyebrow="About"
      title="What Galago is"
      lede="A Nigeria-focused naira wallet for airtime, mobile data and bills, funded with Paystack or USDT, with hold-and-release protection when a provider confirms a failure."
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "AboutPage",
          url: `${siteUrl}/about`,
          name: "About Galago",
          description: site.description,
          mainEntity: { "@id": `${siteUrl}/#organization` },
          inLanguage: "en-NG",
        }}
      />
      <div className="space-y-10 text-[16px] leading-relaxed">
        <section className="space-y-3">
          <h2 className="text-3xl font-black uppercase tracking-tight">The wallet</h2>
          <p className="m-0">
            Galago holds one balance in Nigerian naira. You add money with
            Paystack (card, bank transfer or USSD) or with crypto. USDT on
            TRC20 is the default crypto network. A confirmed crypto deposit is
            converted into naira. The balance you spend, and the balance a
            refund returns, is naira.
          </p>
          <p className="m-0">
            From that balance you can buy airtime and data for MTN, Airtel,
            Glo and 9mobile, and pay electricity, cable TV and education
            products when the catalogue lists them. Travel eSIM purchases are
            coming soon. They stay switched off until the provider approves
            Galago, so the wallet cannot be charged for an eSIM yet.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-3xl font-black uppercase tracking-tight">
            Hold and release
          </h2>
          <p className="m-0">
            Marketplace orders reserve the naira until delivery is confirmed.
            A confirmed delivery settles the reserve. A confirmed failure
            releases it back to your available balance without a separate
            refund request.
          </p>
          <p className="m-0">
            Airtime, data and bills work as a debit at purchase. If the
            provider confirms the purchase failed, Galago refunds that amount
            to the wallet automatically. A pending result stays pending.
            Galago does not treat an unknown outcome as a failure.
          </p>
          <p className="m-0">
            Prices for those bills are the provider cost plus a 10% markup.
            The total you confirm is the amount debited and the amount a
            confirmed failure returns.
          </p>
          <Link href="/hold-and-release" className="inline-block font-bold text-[var(--bl)] underline">
            Read how refunds work
          </Link>
        </section>

        <section className="space-y-3">
          <h2 className="text-3xl font-black uppercase tracking-tight">
            Company details
          </h2>
          <p className="m-0">
            The operating details below are waiting on the founder. They are
            not published in structured data until they are filled in.
          </p>
          <dl className="rounded-2xl bg-white p-5 space-y-4 m-0">
            {placeholders.map(([label, value]) => (
              <div key={label}>
                <dt className="font-black">{label}</dt>
                <dd className="m-0 mt-1 font-mono text-[15px]">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="space-y-3">
          <h2 className="text-3xl font-black uppercase tracking-tight">Support</h2>
          <p className="m-0">
            {supportReplyAim} Use the{" "}
            <Link href="/contact" className="font-bold text-[var(--bl)] underline">
              contact form
            </Link>{" "}
            or email{" "}
            <a className="font-bold text-[var(--bl)] underline" href={`mailto:${site.supportEmail}`}>
              {site.supportEmail}
            </a>
            .
          </p>
        </section>
      </div>
    </PublicPage>
  );
}
