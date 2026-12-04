"use client";

import { CircleAlert, CircleCheck, Info, X } from "lucide-react";

import { cn } from "@/lib/cn";

export interface Toast {
  id: number;
  kind: "success" | "error" | "info";
  message: string;
}

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info } as const;

export function Toasts({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4"
    >
      {toasts.map((toast) => {
        const Icon = ICONS[toast.kind];
        return (
          <div
            key={toast.id}
            role={toast.kind === "error" ? "alert" : "status"}
            className="pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white shadow-xl"
          >
            <Icon
              className={cn(
                "mt-0.5 size-4 shrink-0",
                toast.kind === "success" && "text-emerald-400",
                toast.kind === "error" && "text-rose-400",
                toast.kind === "info" && "text-brand-300",
              )}
              aria-hidden
            />
            <p className="flex-1">{toast.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="-mr-1 rounded-full p-1 text-white/70 transition hover:text-white focus-visible:outline-2 focus-visible:outline-white"
              aria-label="Dismiss notification"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        );
      })}
    </div>
  );
}
