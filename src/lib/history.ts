"use client";

import { useSyncExternalStore } from "react";

import { isModeId, isStrengthId, isStyleId, type ModeId, type StrengthId, type StyleId } from "./options";

/** Rewrite history kept in the browser's localStorage. Nothing is sent to the server. */

export interface HistoryEntry {
  id: string;
  createdAt: number;
  input: string;
  output: string;
  engine: "ai" | "local";
  style: StyleId;
  strength: StrengthId;
  mode: ModeId;
  inputScore: number;
  outputScore: number;
}

const STORAGE_KEY = "humanizer:history:v1";
const MAX_ENTRIES = 30;
const EMPTY: HistoryEntry[] = [];

let cache: HistoryEntry[] | null = null;
const listeners = new Set<() => void>();

function isEntry(value: unknown): value is HistoryEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === "string" &&
    typeof entry.createdAt === "number" &&
    typeof entry.input === "string" &&
    typeof entry.output === "string" &&
    (entry.engine === "ai" || entry.engine === "local") &&
    isStyleId(entry.style) &&
    isStrengthId(entry.strength) &&
    isModeId(entry.mode) &&
    typeof entry.inputScore === "number" &&
    typeof entry.outputScore === "number"
  );
}

function read(): HistoryEntry[] {
  if (cache) return cache;
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    cache = Array.isArray(parsed) ? parsed.filter(isEntry).slice(0, MAX_ENTRIES) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(entries: HistoryEntry[]) {
  const all = entries.slice(0, MAX_ENTRIES);
  let saved: HistoryEntry[] | null = null;
  // If storage is full, drop the oldest entries until the rest fits.
  for (let count = all.length; count >= 0; count -= 1) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all.slice(0, count)));
      saved = all.slice(0, count);
      break;
    } catch {
      // Try again with fewer entries.
    }
  }
  // When storage is unavailable (for example, blocked by the browser), keep history for this session only.
  cache = saved ?? all;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    cache = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useHistory(): HistoryEntry[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function addHistoryEntry(entry: HistoryEntry) {
  write([entry, ...read().filter((item) => item.id !== entry.id)]);
}

export function removeHistoryEntry(id: string) {
  write(read().filter((item) => item.id !== id));
}

export function clearHistory() {
  write([]);
}
