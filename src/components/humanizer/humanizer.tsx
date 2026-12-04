"use client";

import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardPaste,
  Copy,
  FileUp,
  History as HistoryIcon,
  KeyRound,
  LoaderCircle,
  Quote,
  Sparkles,
  Square,
  Trash2,
  TriangleAlert,
  WandSparkles,
} from "lucide-react";
import {
  useCallback,
  useDeferredValue,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type DragEvent,
  type ReactNode,
  type SVGProps,
} from "react";

import { analyzeText, type TextAnalysis } from "@/lib/analysis";
import { cn, makeId } from "@/lib/cn";
import { ACCEPTED_FILE_TYPES, extractTextFromFile, FileExtractError } from "@/lib/file-extract";
import { addHistoryEntry, clearHistory, removeHistoryEntry, useHistory, type HistoryEntry } from "@/lib/history";
import { HumanizeRequestError, newSeed, requestHumanize } from "@/lib/humanize-client";
import { detectCitations } from "@/lib/locks";
import {
  AUTOPILOT_MAX_PASSES,
  AUTOPILOT_TARGET_SCORE,
  MAX_INPUT_WORDS,
  MAX_TEXT_CHARS,
  MIN_INPUT_WORDS,
  MODE_OPTIONS,
  STRENGTH_OPTIONS,
  STYLE_OPTIONS,
  type ModeId,
  type OptionInfo,
  type StrengthId,
  type StyleId,
} from "@/lib/options";
import { SAMPLE_TEXT } from "@/lib/site";
import { countWords, formatCount } from "@/lib/text";

import { HistoryDialog, KeywordsDialog, ModeInfoDialog } from "./dialogs";
import { Modal } from "./modal";
import { AnalysisDetails, ScorePanel } from "./score";
import { Toasts, type Toast } from "./toasts";

interface Version {
  id: string;
  output: string;
  engine: "ai" | "local";
  warnings: string[];
  /** Locked strings the rewrite lost. */
  missing: string[];
  analysis: TextAnalysis;
  style: StyleId;
  strength: StrengthId;
  mode: ModeId;
}

/** Autopilot keeps the draft that preserved the most locked text, then the lowest AI-pattern score. */
function isBetter(candidate: Version, best: Version | null): boolean {
  if (!best) return true;
  if (candidate.missing.length !== best.missing.length) return candidate.missing.length < best.missing.length;
  return candidate.analysis.score < best.analysis.score;
}

/** Rewrites of one input text. "Humanize" again on the same text adds a version. */
interface Session {
  source: string;
  versions: Version[];
  index: number;
}

type Status = { kind: "idle" } | { kind: "running"; message: string };
type DialogName = "history" | "keywords" | "mode" | "analysis";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

function ActionChip({ icon: IconComponent, children, onClick }: { icon: Icon; children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink shadow-sm transition hover:border-brand-300 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-600"
    >
      <IconComponent className="size-4 text-brand-600" aria-hidden />
      {children}
    </button>
  );
}

function IconButton({ label, onClick, children, disabled }: { label: string; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="rounded-full p-2 text-muted transition hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: readonly OptionInfo<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm font-medium text-muted">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value as T)}
          className="cursor-pointer appearance-none rounded-full border border-line bg-white py-2 pl-4 pr-9 text-sm font-semibold text-ink transition hover:border-brand-300 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
      </div>
    </div>
  );
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers and insecure origins: fall back to a hidden textarea.
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    area.remove();
    return copied;
  }
}

export function Humanizer() {
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<ModeId>("basic");
  const [strength, setStrength] = useState<StrengthId>("balance");
  const [style, setStyle] = useState<StyleId>("general");
  const [keywords, setKeywords] = useState<string[]>([]);
  const [lockCitations, setLockCitations] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [analysisTarget, setAnalysisTarget] = useState<"input" | "output">("output");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dragging, setDragging] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [copied, setCopied] = useState(false);
  /** Screen-reader status message; the rewrite itself isn't read out automatically. */
  const [announcement, setAnnouncement] = useState("");

  const history = useHistory();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const toastCounter = useRef(0);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const words = useMemo(() => countWords(input), [input]);
  const deferredInput = useDeferredValue(input);
  const inputAnalysis = useMemo(
    () => (deferredInput.trim() ? analyzeText(deferredInput.slice(0, MAX_TEXT_CHARS)) : null),
    [deferredInput],
  );
  const citationCount = useMemo(
    () => (lockCitations ? detectCitations(deferredInput.slice(0, MAX_TEXT_CHARS)).length : 0),
    [lockCitations, deferredInput],
  );

  const current = session ? session.versions[session.index] : null;
  const outputWords = useMemo(() => (current ? countWords(current.output) : 0), [current]);
  const running = status.kind === "running";
  const tooShort = words > 0 && words < MIN_INPUT_WORDS;
  const tooLong = words > MAX_INPUT_WORDS;
  const canHumanize = !running && !readingFile && words >= MIN_INPUT_WORDS && !tooLong;

  const notify = useCallback((kind: Toast["kind"], message: string) => {
    toastCounter.current += 1;
    const id = toastCounter.current;
    setToasts((list) => [...list.slice(-2), { id, kind, message }]);
    setTimeout(() => setToasts((list) => list.filter((toast) => toast.id !== id)), kind === "error" ? 6000 : 3500);
  }, []);

  const dismissToast = useCallback((id: number) => setToasts((list) => list.filter((toast) => toast.id !== id)), []);

  async function humanize() {
    if (!canHumanize) return;
    const source = input.trim();
    const settings = { style, strength, mode };
    const options = { style, strength, keywords, lockCitations };
    const passes = mode === "autopilot" ? AUTOPILOT_MAX_PASSES : 1;
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setStatus({ kind: "running", message: passes > 1 ? `Autopilot: pass 1 of ${passes}` : "Humanizing your text…" });

    let best: Version | null = null;
    let stoppedEarly: string | null = null;
    try {
      let draft = source;
      for (let pass = 1; pass <= passes; pass += 1) {
        if (pass > 1 && best) {
          setStatus({ kind: "running", message: `Autopilot: pass ${pass} of ${passes} · best score so far ${best.analysis.score}%` });
        }
        let result;
        try {
          result = await requestHumanize({ ...options, text: draft, pass, seed: newSeed() }, controller.signal);
        } catch (requestError) {
          // Keep the best earlier draft if a later Autopilot pass fails or is stopped.
          if (!best) throw requestError;
          stoppedEarly = controller.signal.aborted
            ? "Stopped. Showing the best draft so far."
            : `Autopilot stopped after pass ${pass - 1}: ${requestError instanceof Error ? requestError.message : "request failed"}`;
          break;
        }
        const analysis = analyzeText(result.output);
        const candidate: Version = {
          id: makeId(),
          output: result.output,
          engine: result.engine,
          warnings: result.warnings,
          missing: result.missing,
          analysis,
          ...settings,
        };
        if (isBetter(candidate, best)) best = candidate;
        if (analysis.score <= AUTOPILOT_TARGET_SCORE || result.output.trim() === draft.trim()) break;
        draft = result.output;
      }

      const version = best!;
      const sameSource = session !== null && session.source === source;
      setSession((previous) =>
        previous && previous.source === source
          ? { source, versions: [...previous.versions, version], index: previous.versions.length }
          : { source, versions: [version], index: 0 },
      );
      setAnalysisTarget("output");
      setAnnouncement(
        `Rewrite ${sameSource && session ? session.versions.length + 1 : 1} is ready. AI-pattern score ${version.analysis.score}%.`,
      );
      addHistoryEntry({
        id: version.id,
        createdAt: Date.now(),
        input: source,
        output: version.output,
        engine: version.engine,
        ...settings,
        inputScore: analyzeText(source).score,
        outputScore: version.analysis.score,
      });
      if (stoppedEarly) notify("info", stoppedEarly);
    } catch (requestError) {
      if (controller.signal.aborted) {
        notify("info", "Stopped.");
      } else {
        const message =
          requestError instanceof HumanizeRequestError ? requestError.message : "Something went wrong. Please try again.";
        setError(message);
        notify("error", message);
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setStatus({ kind: "idle" });
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        notify("info", "Your clipboard is empty.");
        return;
      }
      setInput(text);
    } catch {
      notify("info", "Your browser blocked clipboard access. Press Ctrl+V (Cmd+V on Mac) to paste.");
      textareaRef.current?.focus();
    }
  }

  async function loadFile(file: File) {
    setReadingFile(true);
    try {
      const text = await extractTextFromFile(file);
      setInput(text);
      const count = countWords(text);
      if (count > MAX_INPUT_WORDS) {
        notify(
          "info",
          `Loaded ${file.name} (${formatCount(count)} words). Trim it to ${formatCount(MAX_INPUT_WORDS)} words to humanize it.`,
        );
      } else {
        notify("success", `Loaded ${file.name}.`);
      }
    } catch (fileError) {
      notify("error", fileError instanceof FileExtractError ? fileError.message : "Couldn't read this file.");
    } finally {
      setReadingFile(false);
    }
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDragging(true);
  }

  function onDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    const file = event.dataTransfer.files[0];
    if (!file) return;
    event.preventDefault();
    setDragging(false);
    void loadFile(file);
  }

  async function copyOutput() {
    if (!current) return;
    if (await copyToClipboard(current.output)) {
      setCopied(true);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2000);
    } else {
      notify("error", "Couldn't copy automatically. Select the text and copy it manually.");
    }
  }

  async function copyFromHistory(text: string) {
    if (await copyToClipboard(text)) notify("success", "Copied to clipboard.");
    else notify("error", "Couldn't copy this rewrite.");
  }

  function restoreFromHistory(entry: HistoryEntry) {
    setInput(entry.input);
    setStyle(entry.style);
    setStrength(entry.strength);
    setMode(entry.mode);
    setError(null);
    setSession({
      source: entry.input,
      versions: [
        {
          id: entry.id,
          output: entry.output,
          engine: entry.engine,
          warnings: [],
          missing: [],
          analysis: analyzeText(entry.output),
          style: entry.style,
          strength: entry.strength,
          mode: entry.mode,
        },
      ],
      index: 0,
    });
    setDialog(null);
    notify("success", "Restored from history.");
  }

  function showVersion(offset: number) {
    setSession((previous) =>
      previous
        ? { ...previous, index: Math.min(previous.versions.length - 1, Math.max(0, previous.index + offset)) }
        : previous,
    );
  }

  function openAnalysis(target: "input" | "output") {
    setAnalysisTarget(target);
    setDialog("analysis");
  }

  const strengthHint = STRENGTH_OPTIONS.find((option) => option.id === strength)?.hint;
  const styleHint = STYLE_OPTIONS.find((option) => option.id === style)?.hint;
  const analysisShown = analysisTarget === "output" && current ? current.analysis : inputAnalysis;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="overflow-hidden rounded-3xl border border-line bg-white shadow-[0_24px_70px_-28px_rgba(81,60,234,0.35)]">
        <div className="grid md:grid-cols-2">
          {/* Input */}
          <div
            className="relative flex flex-col border-b border-line md:border-b-0 md:border-r"
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
          >
            <label htmlFor="humanizer-input" className="sr-only">
              Text to humanize
            </label>
            <textarea
              id="humanizer-input"
              ref={textareaRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                  event.preventDefault();
                  void humanize();
                }
              }}
              placeholder="Paste or type the AI-generated text you want to humanize…"
              spellCheck
              className="h-80 w-full resize-none bg-transparent p-5 text-base leading-7 text-ink outline-none placeholder:text-muted/70 sm:p-6 md:h-[26rem]"
            />

            {!input && !readingFile ? (
              <div className="pointer-events-none absolute inset-x-0 top-28 flex flex-col items-center gap-3 px-6 md:top-36">
                <div className="pointer-events-auto flex flex-wrap justify-center gap-2">
                  <ActionChip icon={ClipboardPaste} onClick={pasteFromClipboard}>
                    Paste text
                  </ActionChip>
                  <ActionChip icon={Sparkles} onClick={() => setInput(SAMPLE_TEXT)}>
                    Try a sample
                  </ActionChip>
                  <ActionChip icon={FileUp} onClick={() => fileInputRef.current?.click()}>
                    Upload file
                  </ActionChip>
                </div>
                <p className="text-center text-xs text-muted">.txt, .md, .pdf, or .docx up to 10 MB. You can also drop a file here.</p>
              </div>
            ) : null}

            {readingFile ? (
              <div className="absolute inset-0 flex items-center justify-center bg-white/80" role="status">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700">
                  <LoaderCircle className="size-5 animate-spin" aria-hidden />
                  Reading file…
                </span>
              </div>
            ) : null}

            {dragging ? (
              <div className="pointer-events-none absolute inset-2 flex items-center justify-center rounded-2xl border-2 border-dashed border-brand-400 bg-brand-50/90 text-sm font-semibold text-brand-700">
                Drop your file to load its text
              </div>
            ) : null}

            <div className="mt-auto flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-sm">
              <p className={cn("tabular-nums", tooLong ? "font-semibold text-rose-600" : "text-muted")}>
                {formatCount(words)} / {formatCount(MAX_INPUT_WORDS)} words
                {tooShort ? <span className="ml-2 text-amber-700">Add at least {MIN_INPUT_WORDS} words</span> : null}
                {tooLong ? <span className="ml-2">Over the limit</span> : null}
              </p>
              <div className="flex items-center gap-1">
                <IconButton label="Upload a file" onClick={() => fileInputRef.current?.click()} disabled={running || readingFile}>
                  <FileUp className="size-4" aria-hidden />
                </IconButton>
                <IconButton
                  label="Clear text"
                  onClick={() => {
                    setInput("");
                    textareaRef.current?.focus();
                  }}
                  disabled={!input || running}
                >
                  <Trash2 className="size-4" aria-hidden />
                </IconButton>
              </div>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_FILE_TYPES}
              className="hidden"
              tabIndex={-1}
              aria-hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void loadFile(file);
              }}
            />
          </div>

          {/* Output */}
          <div className="relative flex flex-col bg-canvas/40">
            <div className="h-80 overflow-y-auto p-5 sm:p-6 md:h-[26rem]" role="region" aria-label="Humanized text">
              {current ? (
                <div className={cn("transition-opacity", running && "opacity-30")}>
                  <p className="whitespace-pre-wrap break-words text-base leading-7 text-ink">{current.output}</p>
                  {current.warnings.length > 0 ? (
                    <ul className="mt-4 space-y-2">
                      {current.warnings.map((warning) => (
                        <li key={warning} className="flex gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                          <span>{warning}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : !running ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                  <span className="rounded-2xl bg-brand-50 p-3">
                    <WandSparkles className="size-6 text-brand-600" aria-hidden />
                  </span>
                  <p className="max-w-xs text-sm text-muted">Your humanized text will appear here.</p>
                </div>
              ) : null}

              {error && !running ? (
                <div role="alert" className="mt-4 flex gap-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>{error}</span>
                </div>
              ) : null}
            </div>

            {running ? (
              <div className="absolute inset-x-0 top-0 flex h-80 flex-col items-center justify-center gap-4 md:h-[26rem]" role="status">
                <div className="w-3/4 max-w-sm space-y-3" aria-hidden>
                  <div className="h-3 animate-pulse rounded-full bg-brand-100" />
                  <div className="h-3 w-11/12 animate-pulse rounded-full bg-brand-100 [animation-delay:150ms]" />
                  <div className="h-3 w-4/5 animate-pulse rounded-full bg-brand-100 [animation-delay:300ms]" />
                </div>
                <p className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden />
                  {status.message}
                </p>
              </div>
            ) : null}

            <div className="mt-auto flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-sm">
              <p className="text-muted">
                <span className="tabular-nums">{formatCount(outputWords)} words</span>
                {current?.engine === "local" ? (
                  <span className="ml-2 hidden text-xs sm:inline" title="No AI provider is configured on the server">
                    · Built-in rule engine
                  </span>
                ) : null}
              </p>
              <div className="flex items-center gap-1">
                {session && session.versions.length > 1 ? (
                  <div className="mr-1 flex items-center gap-0.5" aria-label="Rewrite versions">
                    <IconButton label="Previous version" onClick={() => showVersion(-1)} disabled={session.index === 0 || running}>
                      <ChevronLeft className="size-4" aria-hidden />
                    </IconButton>
                    <span className="min-w-12 text-center text-xs font-semibold tabular-nums text-muted">
                      {session.index + 1} / {session.versions.length}
                    </span>
                    <IconButton
                      label="Next version"
                      onClick={() => showVersion(1)}
                      disabled={session.index === session.versions.length - 1 || running}
                    >
                      <ChevronRight className="size-4" aria-hidden />
                    </IconButton>
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={copyOutput}
                  disabled={!current || running}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-col gap-4 border-t border-line px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="flex items-center gap-1">
              <div role="radiogroup" aria-label="Rewrite mode" className="inline-flex rounded-full bg-canvas p-1 ring-1 ring-line">
                {MODE_OPTIONS.map((option) => (
                  <label
                    key={option.id}
                    title={option.hint}
                    className={cn(
                      "cursor-pointer rounded-full px-4 py-1.5 text-sm font-semibold transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600",
                      mode === option.id ? "bg-white text-brand-700 shadow-sm" : "text-muted hover:text-ink",
                    )}
                  >
                    <input
                      type="radio"
                      name="humanizer-mode"
                      value={option.id}
                      checked={mode === option.id}
                      onChange={() => setMode(option.id)}
                      disabled={running}
                      className="sr-only"
                    />
                    {option.label}
                  </label>
                ))}
              </div>
              <IconButton label="Compare Basic and Autopilot" onClick={() => setDialog("mode")}>
                <CircleHelp className="size-4" aria-hidden />
              </IconButton>
            </div>
            <SelectField label="Strength" value={strength} options={STRENGTH_OPTIONS} onChange={setStrength} disabled={running} />
            <SelectField label="Style" value={style} options={STYLE_OPTIONS} onChange={setStyle} disabled={running} />
          </div>

          {running ? (
            <button
              type="button"
              onClick={stop}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-brand-200 bg-white px-6 py-3 text-base font-bold text-brand-700 transition hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              <Square className="size-4 fill-current" aria-hidden />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void humanize()}
              disabled={!canHumanize}
              title="Ctrl + Enter (Cmd + Enter on Mac)"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-linear-to-r from-brand-600 to-violet-600 px-6 py-3 text-base font-bold text-white shadow-lg shadow-brand-600/25 transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
            >
              <WandSparkles className="size-5" aria-hidden />
              Humanize AI Text
            </button>
          )}
        </div>

        {/* Tools */}
        <div className="flex flex-col gap-3 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setDialog("history")}
              className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold text-ink transition hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand-600"
            >
              <HistoryIcon className="size-4 text-brand-600" aria-hidden />
              History
              {history.length > 0 ? <span className="text-xs font-medium text-muted">({history.length})</span> : null}
            </button>
            <button
              type="button"
              onClick={() => setDialog("keywords")}
              className={cn(
                "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-brand-600",
                keywords.length > 0 ? "bg-brand-50 text-brand-800" : "text-ink hover:bg-canvas",
              )}
            >
              <KeyRound className="size-4 text-brand-600" aria-hidden />
              Lock keywords
              {keywords.length > 0 ? (
                <span className="rounded-full bg-brand-600 px-1.5 text-xs font-bold text-white">{keywords.length}</span>
              ) : null}
            </button>
            <button
              type="button"
              aria-pressed={lockCitations}
              onClick={() => setLockCitations((value) => !value)}
              title="Keep citations, reference markers, links, and direct quotes exactly as written"
              className={cn(
                "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-brand-600",
                lockCitations ? "bg-brand-50 text-brand-800" : "text-ink hover:bg-canvas",
              )}
            >
              <Quote className="size-4 text-brand-600" aria-hidden />
              Lock citations
              {lockCitations ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-700">
                  <Check className="size-3.5" aria-hidden />
                  {input.trim() ? `${citationCount} found` : "On"}
                </span>
              ) : null}
            </button>
          </div>
          <p className="text-xs text-muted">
            <span className="font-semibold text-ink">{STRENGTH_OPTIONS.find((option) => option.id === strength)?.label}:</span>{" "}
            {strengthHint}. <span className="font-semibold text-ink">{STYLE_OPTIONS.find((option) => option.id === style)?.label}:</span>{" "}
            {styleHint}.
          </p>
        </div>

        <ScorePanel input={inputAnalysis} output={current?.analysis ?? null} onDetails={openAnalysis} />
      </div>

      <KeywordsDialog
        open={dialog === "keywords"}
        onClose={() => setDialog(null)}
        keywords={keywords}
        onChange={setKeywords}
        text={input}
      />
      <ModeInfoDialog open={dialog === "mode"} onClose={() => setDialog(null)} />
      <HistoryDialog
        open={dialog === "history"}
        onClose={() => setDialog(null)}
        entries={history}
        onRestore={restoreFromHistory}
        onCopy={(text) => void copyFromHistory(text)}
        onDelete={removeHistoryEntry}
        onClear={clearHistory}
      />
      <Modal
        open={dialog === "analysis"}
        onClose={() => setDialog(null)}
        title="Why this score?"
        description="How strongly each writing habit points to AI-generated text."
      >
        {current && inputAnalysis ? (
          <div role="tablist" aria-label="Text to analyze" className="mb-5 inline-flex rounded-full bg-canvas p-1 ring-1 ring-line">
            {(["input", "output"] as const).map((target) => (
              <button
                key={target}
                type="button"
                role="tab"
                aria-selected={analysisTarget === target}
                onClick={() => setAnalysisTarget(target)}
                className={cn(
                  "rounded-full px-4 py-1.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-brand-600",
                  analysisTarget === target ? "bg-white text-brand-700 shadow-sm" : "text-muted hover:text-ink",
                )}
              >
                {target === "input" ? "Your text" : "Humanized"}
              </button>
            ))}
          </div>
        ) : null}
        {analysisShown ? <AnalysisDetails analysis={analysisShown} /> : <p className="text-sm text-muted">Add some text to see its analysis.</p>}
      </Modal>

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
