import { Humanizer } from "@/components/humanizer/humanizer";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { Audience, Faq, Features, FinalCta, HowItWorks, WhyHumanize } from "@/components/site/sections";
import { FAQ_ITEMS } from "@/lib/faq";
import { siteConfig } from "@/lib/site";

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ_ITEMS.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: { "@type": "Answer", text: item.answer },
  })),
};

export default function Home() {
  const [lead, ...rest] = siteConfig.headline.split(" ");
  return (
    <>
      <SiteHeader />
      <main id="top" className="flex-1">
        <section id="humanizer" className="relative scroll-mt-16 overflow-hidden px-4 pb-20 pt-12 sm:pt-16">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[38rem] bg-[radial-gradient(45%_60%_at_15%_10%,rgba(81,60,234,0.16),transparent),radial-gradient(40%_55%_at_85%_0%,rgba(205,148,252,0.28),transparent)]"
            aria-hidden
          />
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-balance text-4xl font-extrabold tracking-tight text-ink sm:text-5xl lg:text-6xl">
              <span className="bg-linear-to-r from-brand-600 to-violet-500 bg-clip-text text-transparent">{lead}</span>{" "}
              {rest.join(" ")}
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-balance text-lg leading-8 text-muted">
              Paste AI-generated text and get a natural, <span className="whitespace-nowrap">human-sounding</span> rewrite
              in seconds, with your meaning, facts, and locked keywords kept intact.
            </p>
          </div>
          <div className="mt-10">
            <Humanizer />
          </div>
        </section>
        <WhyHumanize />
        <HowItWorks />
        <Features />
        <Audience />
        <Faq />
        <FinalCta />
      </main>
      <SiteFooter />
      <script
        type="application/ld+json"
        // Static content; "<" is escaped so the JSON can't close the script tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }}
      />
    </>
  );
}
