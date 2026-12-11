import Link from "next/link";
import { GalagoMark, GalagoWordmark } from "@/components/logo";
import { HoldDemo } from "@/components/HoldDemo";
import { GalagoChat } from "@/components/GalagoChat";
import { SignupQRCode } from "@/components/SignupQRCode";
import { PublicFooter } from "@/components/PublicSite";
import { HomeJsonLd } from "@/components/SeoJsonLd";
import { featuredFaqs } from "@/components/seo-content";
import { featureEsimEnabled } from "@/lib/product-flags";

const signupUrl = new URL(
  "/auth/signup",
  process.env.NEXT_PUBLIC_APP_URL || "https://galagong.com"
).toString();

const serviceFacts = [
  {
    title: "What it is",
    body: "A digital services wallet for Nigeria, used in a web browser at galagong.com.",
  },
  {
    title: "Wallet currency",
    body: "Nigerian naira (NGN). On-screen conversions are for reference only.",
  },
  {
    title: "How to fund",
    body: "Paystack in naira, or USDT on the TRC20 network where available.",
  },
  {
    title: "What you can pay for",
    body: featureEsimEnabled()
      ? "Airtime, mobile data, electricity, TV, education and travel eSIM plans."
      : "Airtime, mobile data, electricity, TV and education. Travel eSIMs are coming soon.",
  },
  {
    title: "If it fails",
    body: "A confirmed failed bill is refunded to your wallet. Marketplace orders release a hold when delivery fails.",
  },
  {
    title: "Support",
    body: "Use the contact form or email support@galagong.com with your account email and reference.",
  },
];

/**
 * Galago landing v3
 * Electric blue + lime, bold Outfit, consistent bushbaby mark,
 * marquee ribbons, interactive hold demo.
 * Signup QR lives on the final CTA (next to Create your account).
 */
export default function HomePage() {
  return (
    <main className="min-h-screen bg-[var(--bl)] text-white">
      <HomeJsonLd />
      {/* Nav */}
      <nav className="sticky top-0 z-20 py-3.5 px-0">
        <div className="max-w-[1180px] mx-auto px-6">
          <div className="glass-nav flex items-center gap-2 sm:gap-5 rounded-full py-1.5 pl-2.5 pr-2">
            <Link href="/" className="shrink-0">
              <GalagoWordmark />
            </Link>
            <div className="hidden lg:flex gap-5 flex-1 ml-2 text-[12px] font-bold tracking-[0.06em] uppercase">
              <a href="#services" className="text-white hover:text-[var(--li)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--li)] rounded-sm">
                Services
              </a>
              <a href="#how" className="text-white hover:text-[var(--li)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--li)] rounded-sm">
                How it works
              </a>
              <Link href="/about" className="text-white hover:text-[var(--li)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--li)] rounded-sm">
                About
              </Link>
              <Link href="/faq" className="text-white hover:text-[var(--li)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--li)] rounded-sm">
                FAQ
              </Link>
              <Link href="/contact" className="text-white hover:text-[var(--li)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--li)] rounded-sm">
                Contact
              </Link>
            </div>
            <details className="lg:hidden relative">
              <summary className="cursor-pointer list-none whitespace-nowrap text-[12px] font-bold uppercase tracking-[0.06em] text-white rounded-full px-2 py-2">
                Menu
              </summary>
              <div className="absolute left-0 z-30 mt-2 w-48 rounded-2xl bg-[var(--ink)] p-3 shadow-xl flex flex-col gap-2 text-[13px] font-bold normal-case tracking-normal">
                <a href="#services" className="text-white hover:text-[var(--li)]">Services</a>
                <a href="#how" className="text-white hover:text-[var(--li)]">How it works</a>
                <Link href="/about" className="text-white hover:text-[var(--li)]">About</Link>
                <Link href="/faq" className="text-white hover:text-[var(--li)]">FAQ</Link>
                <Link href="/contact" className="text-white hover:text-[var(--li)]">Contact</Link>
                <Link href="/auth/signin" className="text-white hover:text-[var(--li)] sm:hidden">Sign in</Link>
              </div>
            </details>
            <Link
              href="/auth/signin"
              className="hidden sm:inline text-[12px] font-bold tracking-[0.06em] uppercase whitespace-nowrap text-white hover:text-[var(--li)]"
            >
              Sign in
            </Link>
            <Link href="/auth/signup" className="btn-galago btn-galago-sm">
              Open wallet
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <header className="relative pt-8 pb-0 overflow-hidden">
        <div className="max-w-[1180px] mx-auto px-6 relative">
          <div className="hidden sm:block absolute right-[2%] -top-1 z-[3] bg-[var(--li)] text-[var(--ink)] font-black uppercase leading-none tracking-tight text-[clamp(18px,2.6vw,34px)] px-5 py-4 rounded-[26px] outline outline-2 outline-dashed outline-[var(--ink)] outline-offset-[-8px] rotate-[3deg] text-center pointer-events-none">
            Naira +
            <br />
            USDT
          </div>

          <div className="absolute right-[4%] top-[4%] w-[min(42vw,380px)] aspect-square z-[2] pointer-events-none animate-bob hidden md:block">
            <GalagoMark className="w-full h-full" />
          </div>

          <h1 className="relative z-[1] font-black uppercase tracking-[-0.035em] leading-[0.98] text-[clamp(44px,9vw,120px)] max-w-[14ch] [text-shadow:0_8px_24px_rgba(10,5,90,0.45)]">
            Your digital services. One wallet.
          </h1>

          <p className="relative z-[3] max-w-[460px] text-[17px] mt-8 mb-6 text-white">
            Fund a naira wallet with Paystack or USDT, then pay Nigerian
            airtime, data and bills. If a provider confirms the purchase
            failed, the naira comes back to your wallet.
          </p>

          <div className="relative z-[3] flex flex-wrap gap-3.5 pb-28">
            <Link href="/auth/signup" className="btn-galago">
              Get started
            </Link>
            <a href="#services" className="btn-galago btn-galago-outline">
              Explore services
            </a>
          </div>
        </div>

        {/* Marquee ribbons */}
        <div className="absolute left-[-4%] right-[-4%] bottom-8 z-[4] pointer-events-none" aria-hidden>
          <div className="absolute inset-x-0 -bottom-3.5 bg-[var(--li2)] py-3.5 rotate-[1.3deg] -z-10 overflow-hidden">
            <div className="inline-flex whitespace-nowrap animate-marquee-rev">
              {Array.from({ length: 2 }).map((_, i) => (
                <span key={i} className="inline-flex">
                  {["Wallet control", "Order tracking", "Provider-aware status"].map(
                    (t) => (
                      <span
                        key={t + i}
                        className="font-extrabold text-[clamp(17px,2.2vw,26px)] uppercase tracking-tight px-5 border-r-2 border-[rgba(15,11,59,0.4)] text-[var(--ink)]"
                      >
                        {t}
                      </span>
                    )
                  )}
                </span>
              ))}
            </div>
          </div>
          <div className="bg-[var(--li)] text-[var(--ink)] overflow-hidden whitespace-nowrap py-[18px] -rotate-[2.2deg] shadow-[0_14px_30px_rgba(10,5,90,0.35)]">
            <div className="inline-flex animate-marquee">
              {Array.from({ length: 2 }).map((_, i) => (
                <span key={i} className="inline-flex">
                  {[
                    "Bill payments",
                    "Airtime & data",
                    "Refunds on failure",
                    "Order tracking",
                    "Paystack + USDT where available",
                  ].map((t) => (
                    <span
                      key={t + i}
                      className="font-extrabold text-[clamp(17px,2.2vw,26px)] uppercase tracking-tight px-5 border-r-2 border-[rgba(15,11,59,0.4)]"
                    >
                      {t}
                    </span>
                  ))}
                </span>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* Trust */}
      <section className="bg-white text-[var(--ink)] py-8 relative z-[1]" aria-label="What to expect from Galago">
        <div className="max-w-[1180px] mx-auto px-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              title: "Wallet control",
              body: "Your balance stays available until you choose to place an order.",
            },
            {
              title: "Order visibility",
              body: "Review transaction and order status from your account.",
            },
            {
              title: "Provider-led delivery",
              body: "Timing and fulfilment depend on the selected service.",
            },
            {
              title: "Payment choice",
              body: "See the funding options currently available to you in your wallet.",
            },
          ].map((item) => (
            <article
              key={item.title}
              className="border-l-4 border-[var(--li)] pl-4"
            >
              <h2 className="font-black uppercase tracking-tight">{item.title}</h2>
              <p className="m-0 mt-1 text-sm text-[var(--mu)]">{item.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Services */}
      <section id="services" className="bg-[var(--of)] text-[var(--ink)] py-[110px] relative z-[1]">
        <div className="max-w-[1180px] mx-auto px-6">
          <div className="flex flex-wrap justify-between gap-8 items-end mb-12">
            <h2 className="font-black uppercase tracking-tight text-[clamp(34px,5.4vw,68px)] max-w-[900px] leading-[0.98]">
              Digital services,{" "}
              <span className="inline-block bg-[var(--bl)] text-white rounded-full px-[0.32em] py-[0.02em] outline outline-2 outline-dashed outline-[var(--li)] outline-offset-[-5px]">
                one place
              </span>
            </h2>
            <p className="text-[var(--mu)] max-w-[430px] m-0">
              Explore services in your Galago account. Availability and
              delivery times can vary by provider and product.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                lime: true,
                title: (
                  <>
                    Airtime
                    <br />
                    & data
                  </>
                ),
                body: "Top up MTN, Airtel, Glo and 9mobile when the catalogue lists them.",
                href: "/airtime-data-bills",
                linkLabel: "See networks",
                panel: (
                  <>
                    <div className="flex justify-between bg-white/14 rounded-lg px-2.5 py-1.5">
                      <span>Mobile airtime</span>
                      <span>Top-up</span>
                    </div>
                    <div className="flex justify-between bg-white/14 rounded-lg px-2.5 py-1.5">
                      <span>Mobile data</span>
                      <span>Plans</span>
                    </div>
                    <b className="text-[11px] tracking-[0.08em] uppercase text-center mt-auto opacity-90">
                      Supported networks
                    </b>
                  </>
                ),
              },
              {
                lime: false,
                title: (
                  <>
                    Bill
                    <br />
                    payments
                  </>
                ),
                body: "Pay electricity, TV and education from naira, including a USDT-funded balance.",
                href: "/pay-bills-with-usdt",
                linkLabel: "Pay with USDT",
                panel: (
                  <>
                    <div className="flex justify-between bg-white/14 rounded-lg px-2.5 py-1.5">
                      <span>Electricity</span>
                      <span>Verify</span>
                    </div>
                    <div className="flex justify-between bg-white/14 rounded-lg px-2.5 py-1.5">
                      <span>TV & education</span>
                      <span>Pay</span>
                    </div>
                    <b className="text-[11px] tracking-[0.08em] uppercase text-center mt-auto opacity-90">
                      Eligible services
                    </b>
                  </>
                ),
              },
              {
                lime: false,
                title: (
                  <>
                    Travel
                    <br />
                    eSIMs
                  </>
                ),
                body: featureEsimEnabled()
                  ? "Explore supported destinations and data plans."
                  : "Coming soon. Purchases stay off until the provider approves Galago.",
                comingSoon: !featureEsimEnabled(),
                panel: (
                  <>
                    <div className="flex justify-between bg-white/14 rounded-lg px-2.5 py-1.5">
                      <span>Destinations</span>
                      <span>Browse</span>
                    </div>
                    <div className="flex justify-between bg-white/14 rounded-lg px-2.5 py-1.5">
                      <span>Data plans</span>
                      <span>Compare</span>
                    </div>
                    <b className="text-[11px] tracking-[0.08em] uppercase text-center mt-auto opacity-90">
                      Purchase availability varies
                    </b>
                  </>
                ),
              },
              {
                lime: false,
                title: (
                  <>
                    Order
                    <br />
                    tracking
                  </>
                ),
                body: "Holds release when delivery fails. Confirmed failed bills return to your wallet.",
                href: "/hold-and-release",
                linkLabel: "How refunds work",
                panel: (
                  <>
                    <div className="flex justify-between bg-white/14 rounded-lg px-2.5 py-1.5">
                      <span>Order status</span>
                      <span>Track</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-white/22 overflow-hidden">
                      <i className="block h-full w-[70%] bg-[var(--li)] rounded-full" />
                    </div>
                    <b className="text-[11px] tracking-[0.08em] uppercase text-center mt-auto opacity-90">
                      Provider updates
                    </b>
                  </>
                ),
              },
            ].map((c, i) => (
              <article
                key={i}
                className={`rounded-[22px] px-[22px] pt-[26px] pb-[22px] flex flex-col items-center text-center gap-2 shadow-[0_10px_30px_rgba(42,27,247,0.08)] transition-transform hover:-translate-y-1.5 ${
                  c.lime ? "bg-[var(--li)]" : "bg-white"
                }`}
              >
                <h3 className="text-2xl font-black uppercase leading-none">
                  {c.title}
                </h3>
                {"comingSoon" in c && c.comingSoon && (
                  <p className="m-0 text-[11px] font-black uppercase tracking-[0.12em] text-[var(--bl)]">
                    Coming soon
                  </p>
                )}
                <p
                  className={`m-0 text-sm min-h-[44px] ${
                    c.lime ? "text-[#2b3300]" : "text-[var(--mu)]"
                  }`}
                >
                  {c.body}
                </p>
                <div className="mt-3 w-full bg-[var(--bl)] rounded-2xl p-3.5 text-white shadow-[0_8px_0_var(--bl2)] text-left text-[13px] min-h-[130px] flex flex-col gap-2">
                  {c.panel}
                </div>
                {"href" in c && c.href && (
                  <Link
                    href={c.href}
                    className={`mt-3 text-[12px] font-black uppercase tracking-[0.06em] underline underline-offset-2 ${
                      c.lime ? "text-[var(--ink)]" : "text-[var(--bl)]"
                    }`}
                  >
                    {c.linkLabel}
                  </Link>
                )}
              </article>
            ))}
          </div>

          <div className="pt-[70px] pb-8 text-center font-bold tracking-[0.06em] uppercase text-[13px]">
            Fund your wallet with supported options
            <div className="flex gap-11 justify-center flex-wrap mt-4 text-[22px] tracking-tight normal-case font-extrabold">
              <span>Paystack</span>
              <span>USDT · TRC20</span>
            </div>
            <p className="text-sm normal-case font-medium text-[var(--mu)] mt-3">
              Available payment methods can vary. Check your wallet before
              making a deposit.
            </p>
          </div>
        </div>
      </section>

      {/* At a glance */}
      <section id="glance" className="bg-white text-[var(--ink)] py-[90px]">
        <div className="max-w-[1180px] mx-auto px-6">
          <h2 className="font-black uppercase tracking-tight text-[clamp(30px,4.4vw,52px)] leading-[0.98] max-w-[820px]">
            Galago at a glance
          </h2>
          <p className="text-[var(--mu)] max-w-[560px] mt-3 mb-9">
            A short summary of what Galago is and what it offers in Nigeria.
          </p>
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {serviceFacts.map((fact) => (
              <div key={fact.title} className="rounded-2xl bg-[var(--of)] p-5">
                <dt className="font-black uppercase tracking-tight text-sm">
                  {fact.title}
                </dt>
                <dd className="m-0 mt-2 text-sm text-[var(--mu)]">{fact.body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* How */}
      <section id="how" className="py-[110px] bg-[var(--bl)] text-white">
        <div className="max-w-[1180px] mx-auto px-6">
          <p className="font-black uppercase tracking-tight leading-[1.02] text-[clamp(28px,4.6vw,58px)] max-w-[1000px]">
            Simple to start. Clear to track.{" "}
            <span className="inline-grid place-items-center w-[0.9em] h-[0.9em] rounded-full bg-[var(--li)] text-[var(--ink)] align-[-0.1em] text-[0.8em] mx-[0.1em]">
              ✱
            </span>{" "}
            Order flows follow the selected service.
          </p>
          <HoldDemo />
        </div>
      </section>

      {/* About */}
      <section id="about" className="bg-[var(--of)] text-[var(--ink)] py-[110px]">
        <div className="max-w-[1180px] mx-auto px-6 grid grid-cols-1 md:grid-cols-[0.75fr_1.25fr] gap-10 items-center">
          <div className="mx-auto w-full max-w-[320px]">
            <GalagoMark className="w-full h-auto" />
          </div>
          <div>
            <h2 className="font-black uppercase tracking-tight text-[clamp(34px,5vw,56px)] leading-[0.98]">
              Your orders don&apos;t have to wait for you.
            </h2>
            <p className="text-[var(--mu)] text-[19px] max-w-[520px] mt-4 mb-7">
              Galago routes requests through connected service providers and
              shows status updates in your account. Processing and delivery
              times depend on the service and provider.
            </p>
            <Link
              href="/auth/signup"
              className="btn-galago"
              style={{
                background: "var(--bl)",
                color: "#fff",
                borderColor: "var(--ink)",
              }}
            >
              Open your wallet
            </Link>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="bg-white text-[var(--ink)] py-[100px]">
        <div className="max-w-[1180px] mx-auto px-6">
          <h2 className="font-black uppercase tracking-tight text-[clamp(34px,5vw,56px)] leading-[0.98] mb-10">
            Good to know
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {featuredFaqs.map((item) => (
              <details key={item.question} className="rounded-2xl bg-[var(--of)] p-5">
                <summary className="cursor-pointer font-black">
                  {item.question}
                </summary>
                <p className="mb-0 mt-3 text-[var(--ink)] leading-relaxed">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA + signup QR */}
      <section className="bg-[var(--li)] text-[var(--ink)] py-[100px]">
        <div className="max-w-[1180px] mx-auto px-6">
          <div className="flex flex-col lg:flex-row items-center justify-center gap-10 lg:gap-14">
            <div className="text-center lg:text-left max-w-[520px]">
              <h2 className="font-black uppercase tracking-tight text-[clamp(34px,5vw,56px)] leading-[0.98] mb-4">
                Digital services. Simplified.
              </h2>
              <p className="mb-8 font-medium text-[19px]">
                Manage your wallet, explore available services and follow your
                orders in one place.
              </p>
              <Link
                href="/auth/signup"
                className="btn-galago"
                style={{
                  background: "var(--ink)",
                  color: "var(--li)",
                  boxShadow: "0 5px 0 #000",
                  borderColor: "#000",
                }}
              >
                Create your account
              </Link>
            </div>
            <div className="shrink-0 flex flex-col items-center gap-3">
              <div
                className="relative rounded-[28px] bg-[var(--ink)] p-3.5 shadow-[0_12px_0_#000,0_18px_40px_rgba(10,5,90,0.25)]"
                style={{ outline: "3px dashed var(--ink)", outlineOffset: "6px" }}
              >
                <div className="rounded-[20px] bg-white p-3">
                  <SignupQRCode value={signupUrl} size={168} />
                </div>
              </div>
              <p className="m-0 text-center text-[13px] font-extrabold uppercase tracking-[0.08em]">
                Scan to open signup
              </p>
              <p className="m-0 text-center text-[12px] font-medium text-[var(--ink)] max-w-[200px]">
                Points to Galago on your phone — same create-account flow.
              </p>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
      <GalagoChat />
    </main>
  );
}
