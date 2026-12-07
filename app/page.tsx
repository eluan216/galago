import Link from "next/link";
import { GalagoMark, GalagoWordmark } from "@/components/logo";
import { HoldDemo } from "@/components/HoldDemo";
import { GalagoChat } from "@/components/GalagoChat";
import { SignupQRCode } from "@/components/SignupQRCode";

const signupUrl = new URL(
  "/auth/signup",
  process.env.NEXT_PUBLIC_APP_URL || "https://galagong.com"
).toString();

/**
 * Galago landing v3
 * Electric blue + lime, bold Outfit, consistent bushbaby mark,
 * marquee ribbons, interactive hold demo.
 * Signup QR lives on the final CTA (next to Create your account).
 */
export default function HomePage() {
  return (
    <main className="min-h-screen bg-[var(--bl)] text-white">
      <nav className="sticky top-0 z-20 py-3.5 px-0">
        <div className="max-w-[1180px] mx-auto px-6">
          <div className="glass-nav flex items-center gap-5 sm:gap-7 rounded-full py-1.5 pl-2.5 pr-2">
            <Link href="/" className="shrink-0">
              <GalagoWordmark />
            </Link>
            <div className="hidden sm:flex gap-6 flex-1 ml-2 text-[12px] font-bold tracking-[0.06em] uppercase">
              <a href="#services" className="opacity-85 hover:opacity-100 hover:text-[var(--li)]">
                Services
              </a>
              <a href="#how" className="opacity-85 hover:opacity-100 hover:text-[var(--li)]">
                How it works
              </a>
              <a href="#about" className="opacity-85 hover:opacity-100 hover:text-[var(--li)]">
                About
              </a>
              <a href="#faq" className="opacity-85 hover:opacity-100 hover:text-[var(--li)]">
                FAQ
              </a>
            </div>
            <Link
              href="/auth/signin"
              className="text-[12px] font-bold tracking-[0.06em] uppercase opacity-90 hover:opacity-100"
            >
              Sign in
            </Link>
            <Link href="/auth/signup" className="btn-galago btn-galago-sm">
              Open wallet
            </Link>
          </div>
        </div>
      </nav>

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

          <p className="relative z-[3] max-w-[430px] text-[17px] mt-8 mb-6 text-[#e7e5ff]">
            Explore supported digital services, Nigerian bill payments and
            eSIM plans in one account. Fund your wallet when you're ready,
            place an order, and track its status from your dashboard.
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
                    "eSIM plans",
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
            <article key={item.title} className="border-l-4 border-[var(--li)] pl-4">
              <h2 className="font-black uppercase tracking-tight">{item.title}</h2>
              <p className="m-0 mt-1 text-sm text-[var(--mu)]">{item.body}</p>
            </article>
          ))}
        </div>
      </section>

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
          <p className="text-center text-sm text-[var(--mu)]">
            Airtime, bills, eSIMs, and order tracking live in your dashboard after signup.
          </p>
        </div>
      </section>

      <section id="how" className="py-[110px] bg-[var(--bl)] text-white">
        <div className="max-w-[1180px] mx-auto px-6">
          <p className="font-black uppercase tracking-tight leading-[1.02] text-[clamp(28px,4.6vw,58px)] max-w-[1000px]">
            Simple to start. Clear to track.{" "}
            Order flows follow the selected service.
          </p>
          <HoldDemo />
        </div>
      </section>

      <section id="about" className="bg-[var(--of)] text-[var(--ink)] py-[110px]">
        <div className="max-w-[1180px] mx-auto px-6 grid grid-cols-1 md:grid-cols-[0.75fr_1.25fr] gap-10 items-center">
          <div className="mx-auto w-full max-w-[320px]">
            <GalagoMark className="w-full h-auto" />
          </div>
          <div>
            <h2 className="font-black uppercase tracking-tight text-[clamp(34px,5vw,56px)] leading-[0.98]">
              Your orders don't have to wait for you.
            </h2>
            <p className="text-[var(--mu)] text-[19px] max-w-[520px] mt-4 mb-7">
              Galago routes requests through connected service providers and
              shows status updates in your account.
            </p>
            <Link href="/auth/signup" className="btn-galago">
              Open your wallet
            </Link>
          </div>
        </div>
      </section>

      <section id="faq" className="bg-white text-[var(--ink)] py-[100px]">
        <div className="max-w-[1180px] mx-auto px-6">
          <h2 className="font-black uppercase tracking-tight text-[clamp(34px,5vw,56px)] leading-[0.98] mb-10">
            Good to know
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              {
                question: "When are wallet funds used?",
                answer:
                  "Your balance remains in your wallet until you choose a service and submit an order.",
              },
              {
                question: "How long does an order take?",
                answer:
                  "Timing varies by product and provider. Follow the status shown in your account.",
              },
              {
                question: "What if a purchase fails?",
                answer:
                  "Where a purchase is confirmed as failed, any applicable refund or release follows that service payment workflow.",
              },
              {
                question: "Which payment methods can I use?",
                answer:
                  "Available wallet funding methods are shown in your account and may vary.",
              },
            ].map((item) => (
              <details key={item.question} className="rounded-2xl bg-[var(--of)] p-5">
                <summary className="cursor-pointer font-black">{item.question}</summary>
                <p className="mb-0 mt-3 text-[var(--mu)]">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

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
              <p className="m-0 text-center text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--ink)]/80">
                Scan to open signup
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-[var(--ink)] text-white/70 py-10 text-center text-sm">
        <div className="max-w-[1180px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <GalagoMark className="w-8 h-8" />
            <span className="font-bold text-white">Galago</span>
          </div>
          <div className="flex gap-5 text-[12px]">
            <Link href="/legal#terms" className="hover:text-[var(--li)]">
              Terms
            </Link>
            <Link href="/legal#privacy" className="hover:text-[var(--li)]">
              Privacy
            </Link>
            <Link href="/auth/signin" className="hover:text-[var(--li)]">
              Sign in
            </Link>
          </div>
          <p className="m-0 text-[11px] text-white/45">
            © {new Date().getFullYear()} Galago · galagong.com
          </p>
        </div>
      </footer>

      <GalagoChat />
    </main>
  );
}
