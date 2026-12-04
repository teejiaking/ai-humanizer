"use client";

import { ArrowRight, Check, Copy, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";

import { VERDICT_LABELS, verdictFor } from "@/lib/analysis";
import { cn } from "@/lib/cn";
import type { HistoryEntry } from "@/lib/history";
import { containsLocked, normalizeKeywords } from "@/lib/locks";
import { labelFor, MAX_KEYWORD_LENGTH, MAX_KEYWORDS, MODE_OPTIONS, STRENGTH_OPTIONS, STYLE_OPTIONS } from "@/lib/options";

import { Modal } from "./modal";

const secondaryButton =
  "inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink transition hover:border-brand-300 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50";
const primaryButton =
  "inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

/* ------------------------------------------------------------------ */
/* Lock keywords                                                       */
/* ------------------------------------------------------------------ */

interface KeywordsDialogProps {
  open: boolean;
  onClose: () => void;
  keywords: string[];
  onChange: (keywords: string[]) => void;
  text: string;
}

export function KeywordsDialog({ open, onClose, keywords, onChange, text }: KeywordsDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Lock keywords"
      description="Locked words and phrases stay exactly as written: brand names, product names, technical terms, or anything you don't want changed."
      footer={
        <>
          <button type="button" className={secondaryButton} onClick={() => onChange([])} disabled={keywords.length === 0}>
            Clear all
          </button>
          <button type="button" className={primaryButton} onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <KeywordsEditor keywords={keywords} onChange={onChange} text={text} />
    </Modal>
  );
}

function KeywordsEditor({ keywords, onChange, text }: Omit<KeywordsDialogProps, "open" | "onClose">) {
  const [draft, setDraft] = useState("");
  const full = keywords.length >= MAX_KEYWORDS;

  const add = (event: FormEvent) => {
    event.preventDefault();
    // Commas separate several keywords typed at once.
    const next = normalizeKeywords([...keywords, ...draft.split(",")]);
    onChange(next);
    setDraft("");
  };

  return (
    <div>
      <form onSubmit={add} className="flex gap-2">
        <label htmlFor="keyword-input" className="sr-only">
          Keyword to lock
        </label>
        <input
          id="keyword-input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={MAX_KEYWORD_LENGTH * 4}
          disabled={full}
          data-autofocus
          placeholder={full ? `Up to ${MAX_KEYWORDS} keywords` : "e.g. Humanly, machine learning, GDPR"}
          className="min-w-0 flex-1 rounded-full border border-line px-4 py-2 text-sm outline-none transition placeholder:text-muted/70 focus:border-brand-400 focus:ring-2 focus:ring-brand-100 disabled:bg-canvas"
        />
        <button type="submit" className={primaryButton} disabled={full || !draft.trim()}>
          <Plus className="size-4" aria-hidden />
          Add
        </button>
      </form>
      <p className="mt-2 text-xs text-muted">Press Enter to add. Separate several keywords with commas.</p>

      {keywords.length > 0 ? (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Locked keywords">
          {keywords.map((keyword) => {
            const found = !text.trim() || containsLocked(text, { value: keyword, kind: "keyword" });
            return (
              <li
                key={keyword}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full py-1 pl-3 pr-1 text-sm font-medium ring-1",
                  found ? "bg-brand-50 text-brand-800 ring-brand-200" : "bg-canvas text-muted ring-line",
                )}
              >
                <span>{keyword}</span>
                {!found ? <span className="text-xs">(not in text)</span> : null}
                <button
                  type="button"
                  onClick={() => onChange(keywords.filter((item) => item !== keyword))}
                  className="rounded-full p-1 transition hover:bg-white focus-visible:outline-2 focus-visible:outline-brand-600"
                  aria-label={`Remove ${keyword}`}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-4 rounded-xl bg-canvas px-4 py-3 text-sm text-muted">No keywords locked yet.</p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Basic vs Autopilot                                                  */
/* ------------------------------------------------------------------ */

export function ModeInfoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const rows = [
    {
      name: "Basic",
      points: ["One rewrite pass", "Fastest results", "Good for light edits and short texts"],
    },
    {
      name: "Autopilot",
      points: [
        "Up to 3 passes",
        "Scores each draft and rewrites the parts that still read as machine-written",
        "Keeps the most natural version, so it takes a little longer",
      ],
    },
  ];
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Basic or Autopilot?"
      description="Both modes keep your meaning and locked text. Autopilot works harder on stubborn drafts."
      footer={
        <button type="button" className={primaryButton} onClick={onClose}>
          Got it
        </button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.name} className="rounded-2xl border border-line p-4">
            <h3 className="font-bold text-ink">{row.name}</h3>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              {row.points.map((point) => (
                <li key={point} className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

interface HistoryDialogProps {
  open: boolean;
  onClose: () => void;
  entries: HistoryEntry[];
  onRestore: (entry: HistoryEntry) => void;
  onCopy: (text: string) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
}

export function HistoryDialog({ open, onClose, entries, onRestore, onCopy, onDelete, onClear }: HistoryDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="History"
      description="Your last 30 rewrites, saved only in this browser."
      footer={
        <>
          <button type="button" className={secondaryButton} onClick={onClear} disabled={entries.length === 0}>
            <Trash2 className="size-4" aria-hidden />
            Clear history
          </button>
          <button type="button" className={primaryButton} onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      {entries.length === 0 ? (
        <p className="rounded-xl bg-canvas px-4 py-6 text-center text-sm text-muted">
          Nothing here yet. Your rewrites will show up after you humanize some text.
        </p>
      ) : (
        <ul className="space-y-3">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-2xl border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>{dateFormat.format(entry.createdAt)}</span>
                <span>
                  {labelFor(STYLE_OPTIONS, entry.style)} · {labelFor(STRENGTH_OPTIONS, entry.strength)} ·{" "}
                  {labelFor(MODE_OPTIONS, entry.mode)}
                </span>
              </div>
              <p className="mt-2 line-clamp-3 text-sm text-ink">{entry.output}</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-xs text-muted">
                  Score {entry.inputScore}%
                  <ArrowRight className="size-3" aria-hidden />
                  <span className="sr-only">to</span>
                  <strong className="text-ink">{entry.outputScore}%</strong> ({VERDICT_LABELS[verdictFor(entry.outputScore)]})
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => onRestore(entry)}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-600"
                  >
                    <RotateCcw className="size-3.5" aria-hidden />
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => onCopy(entry.output)}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand-600"
                  >
                    <Copy className="size-3.5" aria-hidden />
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(entry.id)}
                    className="rounded-full p-1.5 text-muted transition hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-2 focus-visible:outline-brand-600"
                    aria-label="Delete this rewrite"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
