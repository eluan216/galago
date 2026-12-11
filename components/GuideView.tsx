import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { PublicPage } from "@/components/PublicSite";
import type { Guide } from "@/lib/guides";
import { site, siteUrl } from "@/components/seo-content";

function pageUrl(path: string) {
  return `${siteUrl}${path}`;
}

export function GuideView({ guide }: { guide: Guide }) {
  const url = pageUrl(guide.path);
  const graph: Record<string, unknown>[] = [
    {
      "@type": "WebPage",
      "@id": `${url}#webpage`,
      url,
      name: guide.h1,
      description: guide.description,
      isPartOf: { "@id": `${siteUrl}/#website` },
      about: { "@id": `${siteUrl}/#organization` },
      inLanguage: "en-NG",
      dateModified: site.updated,
      breadcrumb: { "@id": `${url}#breadcrumb` },
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: siteUrl,
        },
        {
          "@type": "ListItem",
          position: 2,
          name: guide.h1,
          item: url,
        },
      ],
    },
  ];

  if (guide.faqs.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      url,
      inLanguage: "en-NG",
      mainEntity: guide.faqs.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: { "@type": "Answer", text: faq.answer },
      })),
    });
  }

  if (guide.steps) {
    graph.push({
      "@type": "HowTo",
      name: guide.steps.name,
      description: guide.steps.description,
      inLanguage: "en-NG",
      step: guide.steps.steps.map((step, index) => ({
        "@type": "HowToStep",
        position: index + 1,
        name: step.name,
        text: step.text,
        url: `${url}#steps`,
      })),
    });
  }

  return (
    <PublicPage eyebrow={guide.eyebrow} title={guide.h1} lede={guide.lede}>
      <JsonLd data={{ "@context": "https://schema.org", "@graph": graph }} />
      <div className="space-y-10">
        {guide.sections.map((section) => (
          <section key={section.heading} className="space-y-3">
            <h2 className="text-[clamp(26px,3vw,34px)] font-black uppercase tracking-tight leading-none">
              {section.heading}
            </h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph} className="text-[16px] leading-relaxed m-0">
                {paragraph}
              </p>
            ))}
          </section>
        ))}

        {guide.steps && (
          <section id="steps" className="space-y-4">
            <h2 className="text-[clamp(26px,3vw,34px)] font-black uppercase tracking-tight leading-none">
              {guide.steps.name}
            </h2>
            <p className="m-0 text-[16px] leading-relaxed">{guide.steps.description}</p>
            <ol className="space-y-3 m-0 pl-0 list-none">
              {guide.steps.steps.map((step, index) => (
                <li key={step.name} className="rounded-2xl bg-white p-4 flex gap-4">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--li)] text-[var(--ink)] font-black">
                    {index + 1}
                  </span>
                  <span>
                    <span className="block font-black">{step.name}</span>
                    <span className="block mt-1 text-[15px] leading-relaxed">
                      {step.text}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {guide.faqs.length > 0 && (
          <section className="space-y-3" aria-labelledby="guide-faq">
            <h2 id="guide-faq" className="text-[clamp(26px,3vw,34px)] font-black uppercase tracking-tight">
              FAQ
            </h2>
            {guide.faqs.map((faq) => (
              <details key={faq.question} className="rounded-2xl bg-white p-5">
                <summary className="cursor-pointer font-black">{faq.question}</summary>
                <p className="mb-0 mt-3 leading-relaxed">{faq.answer}</p>
              </details>
            ))}
          </section>
        )}

        {guide.related.length > 0 && (
          <section className="space-y-3" aria-labelledby="guide-related">
            <h2 id="guide-related" className="text-2xl font-black uppercase tracking-tight">
              Related
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 m-0 p-0 list-none">
              {guide.related.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="block h-full rounded-2xl bg-white p-4 hover:outline hover:outline-2 hover:outline-[var(--bl)]"
                  >
                    <span className="block font-black text-[var(--bl)]">{item.title}</span>
                    <span className="block mt-1 text-sm leading-relaxed">{item.description}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="rounded-[28px] bg-[var(--li)] text-[var(--ink)] p-6 sm:p-8">
          <h2 className="text-3xl font-black uppercase tracking-tight leading-none m-0">
            Open a Galago wallet
          </h2>
          <p className="mt-3 mb-5 text-[16px] leading-relaxed max-w-[36rem]">
            Create an account, fund it with Paystack or USDT, and pay from
            your dashboard.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/auth/signup"
              className="btn-galago"
              style={{ background: "var(--ink)", color: "var(--li)", borderColor: "#000" }}
            >
              Create your account
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center font-black underline underline-offset-2"
            >
              Contact support
            </Link>
          </div>
        </section>
      </div>
    </PublicPage>
  );
}
