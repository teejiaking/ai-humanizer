import {
  ArrowRight,
  BookOpen,
  Briefcase,
  ChevronDown,
  FileUp,
  Gauge,
  GraduationCap,
  History,
  KeyRound,
  Languages,
  Layers,
  Newspaper,
  PenLine,
  Quote,
  Repeat,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
} from "lucide-react";
import type { ComponentType, ReactNode, SVGProps } from "react";

import { FAQ_ITEMS } from "@/lib/faq";
import { MAX_INPUT_WORDS, STYLE_OPTIONS } from "@/lib/options";
import { siteConfig } from "@/lib/site";
import { formatCount } from "@/lib/text";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

function SectionHeading({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-sm font-bold uppercase tracking-widest text-brand-600">{eyebrow}</p>
      <h2 id={id} className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
        {title}
      </h2>
      {children ? <p className="mt-4 text-lg leading-8 text-muted">{children}</p> : null}
    </div>
  );
}

function IconBadge({ icon: IconComponent }: { icon: Icon }) {
  return (
    <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
      <IconComponent className="size-5" aria-hidden />
    </span>
  );
}

export function WhyHumanize() {
  const points: { icon: Icon; title: string; text: string }[] = [
    {
      icon: PenLine,
      title: "Sounds like a person",
      text: "Varied sentence rhythm, plain words, and transitions only where they help the reader.",
    },
    {
      icon: ShieldCheck,
      title: "Keeps what matters",
      text: "Facts, numbers, names, and the order of your ideas stay put. Lock keywords and citations to keep them word for word.",
    },
    {
      icon: Gauge,
      title: "Shows its work",
      text: "The AI-pattern score points to the exact phrases and habits that make text read as machine-written.",
    },
  ];
  return (
    <section className="scroll-mt-20 bg-canvas py-20 sm:py-24" aria-labelledby="why-title">
      <div className="mx-auto max-w-6xl px-4">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-brand-600">Why humanize AI text?</p>
            <h2 id="why-title" className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
              AI drafts are fast. They also tend to sound the same.
            </h2>
            <p className="mt-5 text-lg leading-8 text-muted">
              Language models lean on the same habits: inflated words like &ldquo;delve&rdquo; and &ldquo;pivotal,&rdquo; stock
              openers like &ldquo;Moreover,&rdquo; and sentences that all run about the same length. Readers notice. {siteConfig.name}{" "}
              rewrites those habits so your draft reads like something a person sat down and wrote.
            </p>
          </div>
          <ul className="space-y-4">
            {points.map((point) => (
              <li key={point.title} className="flex gap-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-line">
                <IconBadge icon={point.icon} />
                <div>
                  <h3 className="font-bold text-ink">{point.title}</h3>
                  <p className="mt-1 text-muted">{point.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  const steps = [
    { title: "Add your text", text: "Paste it, type it, or upload a .txt, .md, .pdf, or .docx file." },
    {
      title: "Pick a style and strength",
      text: "Choose one of seven writing styles and three rewrite strengths, then click Humanize AI Text.",
    },
    {
      title: "Review and copy",
      text: "Compare the AI-pattern score before and after, flip between versions, and copy the one you like.",
    },
  ];
  return (
    <section id="how-it-works" className="scroll-mt-20 py-20 sm:py-24" aria-labelledby="how-title">
      <div className="mx-auto max-w-6xl px-4">
        <SectionHeading id="how-title" eyebrow="How it works" title="Humanize AI text in three steps" />
        <ol className="mt-14 grid gap-6 md:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="relative rounded-3xl border border-line bg-white p-6">
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-brand-600 text-lg font-extrabold text-white">
                {index + 1}
              </span>
              <h3 className="mt-5 text-lg font-bold text-ink">{step.title}</h3>
              <p className="mt-2 text-muted">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Features() {
  const features: { icon: Icon; title: string; text: string }[] = [
    {
      icon: Layers,
      title: "Seven writing styles",
      text: `${STYLE_OPTIONS.map((option) => option.label).join(", ").replace(/, ([^,]*)$/, ", and $1")}.`,
    },
    {
      icon: SlidersHorizontal,
      title: "Three rewrite strengths",
      text: "Quality for light edits, Balance for everyday rewrites, and Enhanced for a full rework.",
    },
    {
      icon: Repeat,
      title: "Autopilot mode",
      text: "Rewrites up to three times, scores each draft, and keeps the most natural one.",
    },
    {
      icon: KeyRound,
      title: "Lock keywords",
      text: "Brand names, product names, and technical terms stay exactly as you typed them.",
    },
    {
      icon: Quote,
      title: "Lock citations",
      text: "References like (Smith, 2021) and [3], links, DOIs, and direct quotes come through unchanged.",
    },
    {
      icon: Target,
      title: "Explainable score",
      text: "See which phrases and habits push the AI-pattern score up, not just a number.",
    },
    {
      icon: FileUp,
      title: "File upload",
      text: "Load .txt, .md, .pdf, and .docx files up to 10 MB. Files are read in your browser.",
    },
    {
      icon: History,
      title: "Private history",
      text: "Your last 30 rewrites stay in this browser. No account, no sign-up.",
    },
    {
      icon: Languages,
      title: "Works in your language",
      text: "With an AI model connected, text comes back in the language you pasted it in.",
    },
  ];
  return (
    <section id="features" className="scroll-mt-20 bg-canvas py-20 sm:py-24" aria-labelledby="features-title">
      <div className="mx-auto max-w-6xl px-4">
        <SectionHeading id="features-title" eyebrow="Features" title="Everything you need to rewrite AI text well">
          Control how much changes, keep the words that matter, and see why a draft reads the way it does.
        </SectionHeading>
        <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <li key={feature.title} className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-line">
              <IconBadge icon={feature.icon} />
              <h3 className="mt-4 font-bold text-ink">{feature.title}</h3>
              <p className="mt-2 text-muted">{feature.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Audience() {
  const groups: { icon: Icon; title: string; text: string }[] = [
    {
      icon: GraduationCap,
      title: "Students",
      text: "Turn AI-assisted notes and outlines into writing that sounds like you. Follow your school's rules on AI use.",
    },
    {
      icon: Briefcase,
      title: "Professionals",
      text: "Make reports, proposals, and emails read like a colleague wrote them, not a template.",
    },
    {
      icon: Newspaper,
      title: "Writers and marketers",
      text: "Give blog posts, newsletters, and product pages a natural voice that keeps readers reading.",
    },
    {
      icon: BookOpen,
      title: "Non-native speakers",
      text: "Smooth out stiff or awkward phrasing while keeping exactly what you meant to say.",
    },
  ];
  return (
    <section className="py-20 sm:py-24" aria-labelledby="audience-title">
      <div className="mx-auto max-w-6xl px-4">
        <SectionHeading id="audience-title" eyebrow="Who it's for" title="Made for anyone who writes with AI" />
        <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {groups.map((group) => (
            <li key={group.title} className="rounded-3xl border border-line p-6">
              <IconBadge icon={group.icon} />
              <h3 className="mt-4 font-bold text-ink">{group.title}</h3>
              <p className="mt-2 text-muted">{group.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section id="faq" className="scroll-mt-20 bg-canvas py-20 sm:py-24" aria-labelledby="faq-title">
      <div className="mx-auto max-w-3xl px-4">
        <SectionHeading id="faq-title" eyebrow="FAQ" title="Frequently asked questions" />
        <div className="mt-12 space-y-3">
          {FAQ_ITEMS.map((item) => (
            <details key={item.question} className="group rounded-2xl bg-white px-6 py-1 shadow-sm ring-1 ring-line open:ring-brand-200">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-bold text-ink focus-visible:outline-2 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden">
                {item.question}
                <ChevronDown className="size-5 shrink-0 text-muted transition group-open:rotate-180" aria-hidden />
              </summary>
              <p className="pb-5 leading-7 text-muted">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section className="py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4">
        <div className="relative overflow-hidden rounded-[2rem] bg-ink px-6 py-14 text-center sm:px-12">
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_20%_0%,rgba(81,60,234,0.55),transparent),radial-gradient(50%_70%_at_90%_100%,rgba(205,148,252,0.35),transparent)]"
            aria-hidden
          />
          <div className="relative">
            <Sparkles className="mx-auto size-8 text-brand-300" aria-hidden />
            <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Ready to make your draft sound human?
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-lg text-white/75">
              Paste up to {formatCount(MAX_INPUT_WORDS)} words and get a natural rewrite in seconds.
            </p>
            <a
              href="#humanizer"
              className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-bold text-ink transition hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Humanize your text
              <ArrowRight className="size-4" aria-hidden />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
