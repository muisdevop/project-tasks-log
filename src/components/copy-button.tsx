"use client";

import { useState } from "react";
import { copyText } from "@/lib/clipboard";

export function CopyButton({
  value,
  label = "Copy",
  className = "",
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [result, setResult] = useState<"idle" | "copied" | "failed">("idle");

  async function onCopy() {
    setResult((await copyText(value)) ? "copied" : "failed");
  }

  return (
    <button
      type="button"
      onClick={() => void onCopy()}
      className={
        className ||
        "rounded-lg border border-zinc-300/70 bg-white/80 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-white dark:border-zinc-600/60 dark:bg-zinc-800/80 dark:text-zinc-300 dark:hover:bg-zinc-800"
      }
    >
      {result === "copied" ? "Copied" : result === "failed" ? "Copy failed" : label}
    </button>
  );
}
