/**
 * Structured data for Google, Bing and AI answer engines.
 * Organization + WebSite + WebPage + SoftwareApplication + Services +
 * FAQPage + HowTo, all from the shared copy in seo-content.ts.
 */

import { faqs, services, site, siteUrl } from "@/components/seo-content";

const organizationId = `${siteUrl}/#organization`;
const websiteId = `${siteUrl}/#website`;
const webpageId = `${siteUrl}/#webpage`;
const faqId = `${siteUrl}/#faq`;

export function SeoJsonLd() {
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": organizationId,
        name: site.name,
        url: siteUrl,
        logo: {
          "@type": "ImageObject",
          url: `${siteUrl}/icon.svg`,
        },
        description: site.description,
        areaServed: { "@type": "Country", name: site.country },
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer support",
          email: site.supportEmail,
          availableLanguage: ["en"],
          areaServed: "NG",
        },
      },
      {
        "@type": "WebSite",
        "@id": websiteId,
        url: siteUrl,
        name: site.name,
        description: site.tagline,
        publisher: { "@id": organizationId },
        inLanguage: "en-NG",
      },
      {
        "@type": "WebPage",
        "@id": webpageId,
        url: siteUrl,
        name: "Galago — digital services, one wallet",
        description: site.description,
        isPartOf: { "@id": websiteId },
        about: { "@id": organizationId },
        mainEntity: { "@id": faqId },
        inLanguage: "en-NG",
        dateModified: site.updated,
      },
      {
        "@type": "SoftwareApplication",
        name: site.name,
        applicationCategory: "FinanceApplication",
        operatingSystem: "Web",
        url: siteUrl,
        description: site.description,
        featureList: services.map((s) => s.name),
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "NGN",
        },
        inLanguage: "en-NG",
        countriesSupported: "NG",
        publisher: { "@id": organizationId },
      },
      {
        "@type": "ItemList",
        name: "Galago services",
        itemListElement: services.map((service, index) => ({
          "@type": "ListItem",
          position: index + 1,
          item: {
            "@type": "Service",
            name: service.name,
            description: service.description,
            provider: { "@id": organizationId },
            areaServed: { "@type": "Country", name: site.country },
          },
        })),
      },
      {
        "@type": "FAQPage",
        "@id": faqId,
        url: `${siteUrl}/#faq`,
        inLanguage: "en-NG",
        mainEntity: faqs.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: faq.answer,
          },
        })),
      },
      {
        "@type": "HowTo",
        name: "How to place an order with Galago",
        description:
          "Fund your Galago wallet, place an order, and follow the provider result.",
        totalTime: "PT5M",
        step: [
          {
            "@type": "HowToStep",
            position: 1,
            name: "Fund",
            text: "Add money with a payment method that is available in your wallet. A successful deposit shows in your naira balance.",
            url: `${siteUrl}/#how`,
          },
          {
            "@type": "HowToStep",
            position: 2,
            name: "Order",
            text: "Pick a service and enter the recipient or account details. For hold-based orders, the amount is reserved while delivery is pending.",
            url: `${siteUrl}/#how`,
          },
          {
            "@type": "HowToStep",
            position: 3,
            name: "Settle",
            text: "A confirmed delivery settles the reserved amount. A confirmed failure releases it under the service refund workflow.",
            url: `${siteUrl}/#how`,
          },
        ],
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(graph) }}
    />
  );
}
