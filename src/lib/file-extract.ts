import { MAX_FILE_BYTES } from "./options";
import { normalizeNewlines } from "./text";

/** Extracts plain text from uploaded files entirely in the browser. */

export const ACCEPTED_FILE_TYPES =
  ".txt,.md,.markdown,.pdf,.docx,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const MAX_PDF_PAGES = 300;
const PDF_TIMEOUT_MS = 30_000;

export class FileExtractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileExtractError";
  }
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function tidy(text: string): string {
  return normalizeNewlines(text)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The fields of a PDF.js text item that paragraph detection needs. */
export interface PdfTextItem {
  str: string;
  y: number;
  hasEOL: boolean;
}

interface PdfLine {
  text: string;
  y: number;
}

function linesOf(items: readonly PdfTextItem[]): PdfLine[] {
  const lines: PdfLine[] = [];
  let text = "";
  let y: number | null = null;
  const flush = () => {
    if (text.trim() && y !== null) lines.push({ text: text.replace(/\s+/g, " ").trim(), y });
    text = "";
    y = null;
  };
  for (const item of items) {
    if (item.str) {
      if (y === null && item.str.trim()) y = item.y;
      text += item.str;
    }
    if (item.hasEOL) flush();
  }
  flush();
  return lines;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const SENTENCE_END = /[.!?:"”)]$/;
const PARAGRAPH_START = /^[\p{Lu}\d"“(•\-*]/u;

/**
 * PDF text has a hard break at the end of every visual line. Rebuild paragraphs
 * from line positions: a larger vertical gap than usual, or a short line that
 * ends a sentence, starts a new paragraph. Everything else is joined.
 */
export function pdfItemsToText(pages: readonly (readonly PdfTextItem[])[]): string {
  const paragraphs: string[] = [];
  let current = "";
  let previous: PdfLine | null = null;

  const append = (line: PdfLine) => {
    if (!current) current = line.text;
    else if (/\p{L}-$/u.test(current) && /^\p{Ll}/u.test(line.text)) current = current.slice(0, -1) + line.text;
    else current = `${current} ${line.text}`;
  };
  const breakParagraph = () => {
    if (current) paragraphs.push(current);
    current = "";
  };

  for (const items of pages) {
    const lines = linesOf(items);
    const gaps = lines.slice(1).map((line, index) => lines[index].y - line.y).filter((gap) => gap > 0);
    const typicalGap = median(gaps);
    const typicalLength = median(lines.map((line) => line.text.length));

    lines.forEach((line, index) => {
      if (previous) {
        const shortEnding =
          SENTENCE_END.test(previous.text) && previous.text.length < typicalLength * 0.8 && PARAGRAPH_START.test(line.text);
        let isBreak = shortEnding;
        if (index > 0) {
          const gap = previous.y - line.y;
          // A jump up the page (new column) or an unusually large gap separates paragraphs.
          if (gap <= 0 || (typicalGap > 0 && gap > typicalGap * 1.35)) isBreak = isBreak || PARAGRAPH_START.test(line.text);
        }
        if (isBreak) breakParagraph();
      }
      append(line);
      previous = line;
    });
  }
  breakParagraph();
  return paragraphs.join("\n\n");
}

async function extractPdf(file: File): Promise<string> {
  const { extractTextItems, getDocumentProxy } = await import("unpdf");
  const work = (async () => {
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()), { maxImageSize: 16_777_216 });
    try {
      if (pdf.numPages > MAX_PDF_PAGES) {
        throw new FileExtractError(`This PDF has ${pdf.numPages} pages. The limit is ${MAX_PDF_PAGES}.`);
      }
      const { items } = await extractTextItems(pdf);
      return pdfItemsToText(items);
    } finally {
      void pdf.loadingTask.destroy();
    }
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new FileExtractError("Reading this PDF took too long.")), PDF_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function extractDocx(file: File): Promise<string> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return value;
}

export async function extractTextFromFile(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new FileExtractError("This file is larger than 10 MB.");
  const extension = extensionOf(file.name);

  let text: string;
  try {
    switch (extension) {
      case "txt":
      case "md":
      case "markdown":
        text = await file.text();
        break;
      case "pdf":
        text = await extractPdf(file);
        break;
      case "docx":
        text = await extractDocx(file);
        break;
      case "doc":
        throw new FileExtractError("Old .doc files aren't supported. Save the file as .docx and try again.");
      default:
        throw new FileExtractError("Unsupported file type. Use a .txt, .md, .pdf, or .docx file.");
    }
  } catch (error) {
    if (error instanceof FileExtractError) throw error;
    throw new FileExtractError("Couldn't read this file. It may be damaged or password-protected.");
  }

  const result = tidy(text);
  if (!result) {
    throw new FileExtractError(
      extension === "pdf" ? "No text found in this PDF. Scanned PDFs need OCR first." : "This file doesn't contain any text.",
    );
  }
  return result;
}
