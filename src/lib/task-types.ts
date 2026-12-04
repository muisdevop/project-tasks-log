/**
 * GitHub-style work classification shared by the API validators, the board UI
 * and the docs. Pure data with no imports, so `scripts/generate-openapi.ts`
 * can load it in a bare Node process.
 */
export const TASK_TYPES = ["issue", "bug", "improvement", "feature", "chore"] as const;

export type TaskType = (typeof TASK_TYPES)[number];

export const DEFAULT_TASK_TYPE: TaskType = "issue";

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  issue: "Issue",
  bug: "Bug",
  improvement: "Improvement",
  feature: "Feature",
  chore: "Chore",
};

export const TASK_TYPE_HINTS: Record<TaskType, string> = {
  issue: "Something to investigate or do",
  bug: "Something broken",
  improvement: "Make existing work better",
  feature: "A new capability",
  chore: "Routine maintenance",
};

/** Badge/pill colours, kept together so every surface reads the same. */
export const TASK_TYPE_BADGE_CLASSES: Record<TaskType, string> = {
  issue:
    "border-emerald-200/60 bg-emerald-50 text-emerald-700 dark:border-emerald-800/40 dark:bg-emerald-900/20 dark:text-emerald-300",
  bug:
    "border-red-200/60 bg-red-50 text-red-700 dark:border-red-800/40 dark:bg-red-900/20 dark:text-red-300",
  improvement:
    "border-sky-200/60 bg-sky-50 text-sky-700 dark:border-sky-800/40 dark:bg-sky-900/20 dark:text-sky-300",
  feature:
    "border-violet-200/60 bg-violet-50 text-violet-700 dark:border-violet-800/40 dark:bg-violet-900/20 dark:text-violet-300",
  chore:
    "border-zinc-300/60 bg-zinc-100 text-zinc-700 dark:border-zinc-600/40 dark:bg-zinc-800/60 dark:text-zinc-300",
};

export function normalizeTaskType(value: unknown): TaskType {
  return TASK_TYPES.includes(value as TaskType) ? (value as TaskType) : DEFAULT_TASK_TYPE;
}
