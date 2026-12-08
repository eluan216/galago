/**
 * Structured data for Google / Bing (Organization + WebSite + SoftwareApplication).
 * GEO: Nigeria / en-NG audience signals via description and areaServed.
 */

const siteUrl =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "https://galagong.com";

export function SeoJsonLd() {
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#organization`,
        name: "Galago",
        url: siteUrl,
        logo: `${siteUrl}/icon.svg`,
        description:
          "Galago is a digital services wallet for Nigeria — Naira and crypto funding, bill payments, and social engagements.",
        areaServed: {
          "@type": "Country",
          name: "Nigeria",
        },
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer support",
          email: "ogumaeluan@gmail.com",
          availableLanguage: ["en"],
          areaServed: "NG",
        },
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: "Galago",
        description:
          "Digital services, one wallet. Built for Nigerian users.",
        publisher: { "@id": `${siteUrl}/#organization` },
        inLanguage: "en-NG",
        potentialAction: {
          "@type": "SearchAction",
          target: `${siteUrl}/auth/signup`,
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "SoftwareApplication",
        name: "Galago",
        applicationCategory: "FinanceApplication",
        operatingSystem: "Web",
        url: siteUrl,
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "NGN",
        },
        description:
          "Wallet for airtime, bills, social engagements, and multi-currency display with Naira settlement.",
        inLanguage: "en-NG",
        countriesSupported: "NG",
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
