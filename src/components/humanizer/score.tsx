"use client";

import { Gauge } from "lucide-react";

import { VERDICT_LABELS, type TextAnalysis, type Verdict } from "@/lib/analysis";
import { cn } from "@/lib/cn";

const VERDICT_STYLES: Record<Verdict, { bar: string; text: string; chip: string }> = {
  ai: { bar: "bg-rose-500", text: "text-rose-600", chip: "bg-rose-50 text-rose-700 ring-rose-200" },
  mixed: { bar: "bg-amber-500", text: "text-amber-600", chip: "bg-amber-50 text-amber-800 ring-amber-200" },
  human: { bar: "bg-emerald-500", text: "text-emerald-600", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
};

interface MeterProps {
  label: string;
  analysis: TextAnalysis | null;
}

function Meter({ label, analysis }: MeterProps) {
  const style = analysis ? VERDICT_STYLES[analysis.verdict] : null;
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold text-ink">{label}</span>
        {analysis ? (
          <span className={cn("font-bold tabular-nums", style?.text)}>
            {analysis.score}%<span className="ml-1.5 font-medium">{VERDICT_LABELS[analysis.verdict]}</span>
          </span>
        ) : (
          <span className="text-muted">—</span>
        )}
      </div>
      <div
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-line"
        role="meter"
        aria-label={`${label} AI-pattern score`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={analysis?.score ?? 0}
        aria-valuetext={analysis ? `${analysis.score}%, ${VERDICT_LABELS[analysis.verdict]}` : "Not scored yet"}
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-500", style?.bar ?? "bg-transparent")}
          style={{ width: `${analysis ? Math.max(analysis.score, 2) : 0}%` }}
        />
      </div>
    </div>
  );
}

interface ScorePanelProps {
  input: TextAnalysis | null;
  output: TextAnalysis | null;
  onDetails: (target: "input" | "output") => void;
}

export function ScorePanel({ input, output, onDetails }: ScorePanelProps) {
  return (
    <div className="border-t border-line bg-canvas/60 px-4 py-4 sm:px-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="flex items-center gap-2 lg:w-48">
          <Gauge className="size-5 text-brand-600" aria-hidden />
          <h2 className="text-sm font-bold text-ink">AI-pattern score</h2>
        </div>
        <div className="flex flex-1 flex-col gap-4 sm:flex-row sm:gap-8">
          <Meter label="Your text" analysis={input} />
          <Meter label="Humanized" analysis={output} />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onDetails(output ? "output" : "input")}
            disabled={!input && !output}
            className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink transition hover:border-brand-300 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            See why
          </button>
        </div>
      </div>
      <p className="mt-3 text-xs leading-5 text-muted">
        Estimated from writing patterns such as word choice, sentence rhythm, and stock transitions. Third-party AI
        detectors use their own models and may score text differently.
      </p>
    </div>
  );
}

export function AnalysisDetails({ analysis }: { analysis: TextAnalysis }) {
  const style = VERDICT_STYLES[analysis.verdict];
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <span className={cn("text-4xl font-extrabold tabular-nums", style.text)}>{analysis.score}%</span>
        <span className={cn("rounded-full px-3 py-1 text-sm font-semibold ring-1", style.chip)}>
          {VERDICT_LABELS[analysis.verdict]}
        </span>
      </div>
      {!analysis.reliable ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {analysis.english
            ? "This text is short, so the score is less reliable. 50 words or more gives a steadier estimate."
            : "The score is tuned for English. For other languages it only measures sentence rhythm and punctuation."}
        </p>
      ) : null}
      <ul className="space-y-3">
        {analysis.signals.map((signal) => {
          const percent = Math.round(signal.score * 100);
          return (
            <li key={signal.id}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold text-ink">{signal.label}</span>
                <span className="tabular-nums text-muted">{percent}% AI-like</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
                <div
                  className={cn(
                    "h-full rounded-full",
                    percent >= 60 ? "bg-rose-500" : percent >= 30 ? "bg-amber-500" : "bg-emerald-500",
                  )}
                  style={{ width: `${Math.max(percent, 2)}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-muted">{signal.detail}</p>
            </li>
          );
        })}
      </ul>
      {analysis.flagged.length > 0 ? (
        <div>
          <h3 className="text-sm font-semibold text-ink">Phrases that read as AI-written</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {analysis.flagged.map((item) => (
              <li key={item.phrase} className="rounded-full bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 ring-1 ring-rose-200">
                {item.phrase}
                {item.count > 1 ? <span className="ml-1 text-rose-500">×{item.count}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
