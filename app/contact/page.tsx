import type { Metadata } from "next";
import { ContactForm } from "@/components/ContactForm";
import { JsonLd } from "@/components/JsonLd";
import { PublicPage } from "@/components/PublicSite";
import { site, siteUrl, supportReplyAim } from "@/components/seo-content";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Contact Galago support about wallet funding, airtime, bills or refunds. Galago aims to reply within one business day.",
  alternates: { canonical: "/contact" },
  openGraph: {
    type: "website",
    url: "/contact",
    title: "Contact Galago support",
    description: supportReplyAim,
  },
};

export default function ContactPage() {
  return (
    <PublicPage
      eyebrow="Support"
      title="Contact Galago"
      lede={`${supportReplyAim} If the form cannot be sent, email ${site.supportEmail}.`}
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ContactPage",
          url: `${siteUrl}/contact`,
          name: "Contact Galago",
          description: supportReplyAim,
          mainEntity: {
            "@type": "ContactPoint",
            contactType: "customer support",
            email: site.supportEmail,
            url: `${siteUrl}/contact`,
            availableLanguage: ["en"],
            areaServed: "NG",
          },
        }}
      />
      <div className="space-y-6">
        <p className="m-0 text-[16px] leading-relaxed">
          Include the email on your Galago account and any transaction or
          order reference. Do not send your password, full card number, or a
          provider API key. Signed-in requests are attached to your account.
          Other people&apos;s tickets stay private.
        </p>
        <p className="m-0 text-[15px] leading-relaxed">
          Email fallback:{" "}
          <a
            className="font-bold text-[var(--bl)] underline"
            href={`mailto:${site.supportEmail}`}
          >
            {site.supportEmail}
          </a>
        </p>
        <ContactForm />
      </div>
    </PublicPage>
  );
}
