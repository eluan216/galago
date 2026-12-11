/**
 * Structured data for Google, Bing and AI answer engines.
 * Organization and WebSite are sitewide. The homepage graph (WebPage,
 * services, FAQ, HowTo) is rendered only on `/`.
 */

import { JsonLd } from "@/components/JsonLd";
import {
  featuredFaqs,
  organizationFacts,
  services,
  site,
  siteUrl,
} from "@/components/seo-content";

const organizationId = `${siteUrl}/#organization`;
const websiteId = `${siteUrl}/#website`;
const webpageId = `${siteUrl}/#webpage`;
const faqId = `${siteUrl}/#faq`;

function organizationNode() {
  const node: Record<string, unknown> = {
    "@type": "Organization",
    "@id": organizationId,
    name: site.name,
    url: siteUrl,
    logo: {
      "@type": "ImageObject",
      url: `${siteUrl}/icon.svg`,
    },
    description: site.description,
    email: site.supportEmail,
    areaServed: { "@type": "Country", name: site.country },
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: site.supportEmail,
      availableLanguage: ["en"],
      areaServed: "NG",
      url: `${siteUrl}/contact`,
    },
  };

  // [TODO: Founder to fill] legalName, CAC/RC, registered office, sameAs.
  if (organizationFacts.legalName) {
    node.legalName = organizationFacts.legalName;
  }
  if (organizationFacts.cacRc) {
    node.identifier = organizationFacts.cacRc;
  }
  if (organizationFacts.registeredOffice) {
    node.address = {
      "@type": "PostalAddress",
      ...organizationFacts.registeredOffice,
    };
  }
  if (organizationFacts.sameAs.length > 0) {
    node.sameAs = organizationFacts.sameAs;
  }

  return node;
}

export function OrganizationJsonLd() {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@graph": [
          organizationNode(),
          {
            "@type": "WebSite",
            "@id": websiteId,
            url: siteUrl,
            name: site.name,
            description: site.tagline,
            publisher: { "@id": organizationId },
            inLanguage: "en-NG",
          },
        ],
      }}
    />
  );
}

export function HomeJsonLd() {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "WebPage",
            "@id": webpageId,
            url: siteUrl,
            name: "Galago — naira wallet for airtime, data and bills",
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
            featureList: services.map((service) => service.name),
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
            mainEntity: featuredFaqs.map((faq) => ({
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
            name: "How to pay with Galago",
            description:
              "Fund a naira wallet, place an order, and follow the provider result. Confirmed failures return naira to the wallet.",
            totalTime: "PT5M",
            step: [
              {
                "@type": "HowToStep",
                position: 1,
                name: "Fund",
                text: "Add naira with Paystack, or fund with USDT on TRC20. A confirmed deposit shows in your naira balance.",
                url: `${siteUrl}/#how`,
              },
              {
                "@type": "HowToStep",
                position: 2,
                name: "Order",
                text: "Choose airtime, data or a bill and confirm the amount. Marketplace orders reserve the naira until delivery is confirmed. Bills debit the wallet when you submit them.",
                url: `${siteUrl}/#how`,
              },
              {
                "@type": "HowToStep",
                position: 3,
                name: "Settle or refund",
                text: "A confirmed delivery completes the charge. A confirmed marketplace failure releases the hold. A confirmed failed bill is refunded to the wallet automatically.",
                url: `${siteUrl}/hold-and-release`,
              },
            ],
          },
        ],
      }}
    />
  );
}
