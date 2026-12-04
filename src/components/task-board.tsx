"use client";

import { formatElapsed } from "@/lib/business-time";
import { useMemo, useState } from "react";
import { useStoredState } from "@/hooks/use-stored-state";
import { readApiError, useApiMutation, useKeyedApiMutation } from "@/hooks/use-api-mutation";
import { LazyRichTextEditor as RichTextEditor } from "./rich-text-editor-lazy";
import { RichTextDisplay } from "./rich-text-display";
import { TaskActionModal } from "./task-action-modal";
import { LogNotesModal } from "./log-notes-modal";
import { SubTasks, type SubTask } from "./subtasks";
import { SectionCard } from "@/components/ui/card";
import { StatusBanner } from "@/components/ui/status-banner";
import {
  DEFAULT_TASK_TYPE,
  TASK_TYPE_BADGE_CLASSES,
  TASK_TYPE_HINTS,
  TASK_TYPE_LABELS,
  TASK_TYPES,
  normalizeTaskType,
  type TaskType,
} from "@/lib/task-types";

function formatDateTime(dateString: string): string {
  return new Date(dateString).toLocaleString();
}

type Task = {
  id: number;
  title: string;
  description: string | null;
  status: "in_progress" | "on_hold" | "completed" | "cancelled";
  /** Optional so the board still renders payloads captured before TaskType existed. */
  type?: TaskType;
  elapsedSeconds: number;
  startedAt: string;
  endedAt: string | null;
  completionOutput: string | null;
  cancellationReason: string | null;
  logNotes: string | null;
  subtasks: SubTask[];
};

/** MF-05 UI adoption: one client page of `/api/tasks`. Mirrors LIST_DEFAULT_LIMIT. */
const TASK_PAGE_SIZE = 50;

type TaskBrowse = { tasks: Task[]; nextCursor: string | null };

type BrowseFilters = { term: string; type: TaskType | "all" };

/** Keyed busy flag for the create form; task operations key themselves by task id. */
const CREATE_KEY = "create";

export function TaskBoard({ projectId, tasks }: { projectId: number; tasks: Task[] }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [createType, setCreateType] = useState<TaskType>(DEFAULT_TASK_TYPE);
  const [modalAction, setModalAction] = useState<{ type: "complete" | "cancel"; taskId: number } | null>(null);
  const [logNotesTask, setLogNotesTask] = useState<{ taskId: number; notes: string } | null>(null);
  const [logNotesError, setLogNotesError] = useState<string | null>(null);
  // BG-04: board-level requests (create, hold/resume, notes) stay busy per task
  // id so two parallel operations cannot lose each other's busy flag.
  const { mutate: requestBoard, isBusy, error } = useKeyedApiMutation<string | number>();
  // UX-01: the action modal keeps its own pending/error pair so a failure leaves
  // it mounted with the draft intact instead of surfacing behind the backdrop.
  const {
    mutate: requestAction,
    pending: modalLoading,
    error: modalError,
    setError: setModalError,
  } = useApiMutation();

  // BG-02: collapse state lives in Web Storage. The arrays (not Sets, which do
  // not survive JSON) are the stored shape, and the first render always matches
  // server markup because the value is seeded from the empty fallback.
  const [collapsedTaskList, setCollapsedTaskList] = useStoredState<number[]>(
    `task-board-collapsed-tasks:${projectId}`,
    [],
  );
  const [collapsedProgressDateList, setCollapsedProgressDates] = useStoredState<string[]>(
    `task-board-collapsed-progress-dates:${projectId}`,
    [],
  );
  const [expandedFinishedDateList, setExpandedFinishedDates] = useStoredState<string[]>(
    `task-board-expanded-finished-dates:${projectId}`,
    [],
  );

  const collapsedTaskIds = useMemo(() => new Set(collapsedTaskList), [collapsedTaskList]);
  const collapsedInProgressDates = useMemo(
    () => new Set(collapsedProgressDateList),
    [collapsedProgressDateList],
  );
  const expandedFinishedDates = useMemo(
    () => new Set(expandedFinishedDateList),
    [expandedFinishedDateList],
  );

  function toggleValue<T>(list: T[], value: T): T[] {
    return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  }

  function toggleDateCollapse(date: string, isFinished: boolean) {
    if (isFinished) {
      setExpandedFinishedDates((prev) => toggleValue(prev, date));
    } else {
      setCollapsedProgressDates((prev) => toggleValue(prev, date));
    }
  }

  function toggleTaskCollapse(taskId: number) {
    setCollapsedTaskList((prev) => toggleValue(prev, taskId));
  }

  function taskGroupDate(task: Task, isFinished: boolean): string {
    const source = isFinished && task.endedAt ? task.endedAt : task.startedAt;
    return source.split("T")[0];
  }

  function groupTasksByDate(tasks: Task[], isFinished: boolean): Record<string, Task[]> {
    return tasks.reduce((groups, task) => {
      const date = taskGroupDate(task, isFinished);
      if (!groups[date]) {
        groups[date] = [];
      }
      groups[date].push(task);
      return groups;
    }, {} as Record<string, Task[]>);
  }

  async function createTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = await requestBoard(CREATE_KEY, "/api/tasks", {
      method: "POST",
      body: { projectId, title, description, type: createType },
      fallbackError: "Failed to create task.",
    });
    if (!ok) return;
    setTitle("");
    setDescription("");
    setCreateType(DEFAULT_TASK_TYPE);
    void refreshActiveSearch();
  }

  async function setTaskType(taskId: number, type: TaskType) {
    const ok = await requestBoard(taskId, "/api/tasks", {
      method: "PATCH",
      body: { taskId, action: "set-type", type },
      fallbackError: "Failed to change task type.",
    });
    if (ok) void refreshActiveSearch();
  }

  async function runAction(taskId: number, action: "complete" | "cancel" | "resume" | "hold") {
    if (action === "resume" || action === "hold") {
      const ok = await requestBoard(taskId, "/api/tasks", {
        method: "PATCH",
        body: { taskId, action },
        fallbackError: "Failed to update task.",
      });
      if (ok) void refreshActiveSearch();
      return;
    }

    setModalError(null);
    setModalAction({ type: action, taskId });
  }

  async function handleModalConfirm(details: string) {
    if (!modalAction) return;

    const ok = await requestAction("/api/tasks", {
      method: "PATCH",
      body: {
        taskId: modalAction.taskId,
        action: modalAction.type,
        details: details,
      },
      fallbackError: "Failed to update task.",
    });

    // UX-01: only a success unmounts the modal, so a failed attempt keeps the
    // typed details available for retry.
    if (ok) {
      setModalAction(null);
      void refreshActiveSearch();
    }
  }

  async function handleLogNotes(notes: string) {
    if (!logNotesTask) return;

    const { taskId } = logNotesTask;
    setLogNotesError(null);

    const ok = await requestBoard(taskId, "/api/tasks", {
      method: "PATCH",
      body: { taskId, action: "log-notes", notes: notes },
      fallbackError: "Failed to save notes.",
      onFail: setLogNotesError,
    });

    if (ok) {
      setLogNotesTask(null);
    }
  }

  /* ------------------------------------------------------------------ *
   * MF-05 UI adoption (opt-in, client fetch path only).
   *
   * The default view deliberately stays exactly what the server renders: the
   * full `tasks` prop, no pagination, no extra fetch — the Playwright board
   * marker relies on server-rendered rows and the e2e seeds stay untouched.
   * Only when the operator searches does the board switch to the paged
   * /api/tasks contract (`q` + `limit` + keyset `cursor`), and "Load more"
   * continues that cursor walk. Clearing the search returns to the
   * server-rendered list.
   * ------------------------------------------------------------------ */
  const [searchInput, setSearchInput] = useState("");
  const [typeFilter, setTypeFilter] = useState<TaskType | "all">("all");
  const [activeFilters, setActiveFilters] = useState<BrowseFilters | null>(null);
  const [browse, setBrowse] = useState<TaskBrowse | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);

  async function fetchTaskPage(filters: BrowseFilters, cursor: string | null): Promise<TaskBrowse> {
    const params = new URLSearchParams();
    params.set("projectId", String(projectId));
    params.set("limit", String(TASK_PAGE_SIZE));
    if (filters.term) params.set("q", filters.term);
    if (filters.type !== "all") params.set("type", filters.type);
    if (cursor) params.set("cursor", cursor);
    const response = await fetch(`/api/tasks?${params.toString()}`, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(await readApiError(response, "Failed to load tasks."));
    }
    const data = (await response.json()) as { tasks?: Task[]; nextCursor?: string | null };
    return { tasks: data.tasks ?? [], nextCursor: data.nextCursor ?? null };
  }

  function clearFilters() {
    setSearchInput("");
    setTypeFilter("all");
    setActiveFilters(null);
    setBrowse(null);
    setBrowseError(null);
  }

  async function runBrowse(filters: BrowseFilters) {
    const term = filters.term.trim();
    if (!term && filters.type === "all") {
      clearFilters();
      return;
    }
    const applied: BrowseFilters = { term, type: filters.type };
    setBrowsing(true);
    setBrowseError(null);
    try {
      setBrowse(await fetchTaskPage(applied, null));
      setActiveFilters(applied);
    } catch (cause) {
      setBrowseError(cause instanceof Error ? cause.message : "Failed to load tasks.");
    } finally {
      setBrowsing(false);
    }
  }

  async function runSearch(term: string) {
    await runBrowse({ term, type: typeFilter });
  }

  function changeTypeFilter(next: TaskType | "all") {
    setTypeFilter(next);
    void runBrowse({ term: searchInput, type: next });
  }

  async function loadMore() {
    if (!browse?.nextCursor || !activeFilters) return;
    setBrowsing(true);
    setBrowseError(null);
    try {
      const page = await fetchTaskPage(activeFilters, browse.nextCursor);
      setBrowse({ tasks: [...browse.tasks, ...page.tasks], nextCursor: page.nextCursor });
    } catch (cause) {
      setBrowseError(cause instanceof Error ? cause.message : "Failed to load more tasks.");
    } finally {
      setBrowsing(false);
    }
  }

  /**
   * A successful mutation refreshed the server props; when a filter is active
   * the rendered rows come from the client browse snapshot instead, so the
   * query is re-issued to keep that snapshot honest.
   */
  async function refreshActiveSearch() {
    if (activeFilters) {
      await runBrowse(activeFilters);
    }
  }

  const visibleTasks = browse ? browse.tasks : tasks;

  // MF-05: the three sections render the same slice the server sent when no
  // search is active, and the paged client snapshot when one is — the grouping
  // rules themselves are unchanged from the pre-search board.
  const inProgress = visibleTasks.filter((task) => task.status === "in_progress");
  const onHold = visibleTasks.filter((task) => task.status === "on_hold");
  const finished = visibleTasks.filter(
    (task) => task.status === "completed" || task.status === "cancelled",
  );

  function renderTaskSection(title: string, tasks: Task[], isFinished: boolean) {
    if (tasks.length === 0) return null;

    const groupedTasks = groupTasksByDate(tasks, isFinished);
    const sortedDates = Object.keys(groupedTasks).sort((a, b) => new Date(b).getTime() - new Date(a).getTime());

    return (
      <SectionCard>
        <div className="mb-4 flex items-center gap-3">
          <div className={`flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-lg ${
            title.includes("Progress") 
              ? "bg-linear-to-br from-blue-500 to-indigo-600"
              : "bg-linear-to-br from-emerald-500 to-teal-600"
          }`}>
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {title.includes("Progress") ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              )}
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-zinc-800 dark:text-zinc-100">{title}</h2>
          <span className="rounded-full bg-linear-to-r from-violet-100 to-purple-100 px-3 py-1 text-xs font-medium text-violet-700 dark:from-violet-900/30 dark:to-purple-900/30 dark:text-violet-300">
            {tasks.length} tasks
          </span>
        </div>
        
        <div className="space-y-4">
          {sortedDates.map((date) => {
            const isCollapsed = isFinished
              ? !expandedFinishedDates.has(date)
              : collapsedInProgressDates.has(date);
            const dateTasks = groupedTasks[date];
            
            return (
              <div key={date} className="overflow-hidden rounded-xl border border-zinc-200/50 bg-white/50 backdrop-blur-sm dark:border-zinc-700/50 dark:bg-zinc-800/30">
                <button
                  onClick={() => toggleDateCollapse(date, isFinished)}
                  className="w-full px-4 py-3 flex items-center justify-between bg-linear-to-r from-zinc-50/80 to-zinc-100/80 hover:from-zinc-100/80 hover:to-zinc-200/80 dark:from-zinc-800/50 dark:to-zinc-900/50 dark:hover:from-zinc-800/80 dark:hover:to-zinc-900/80 transition-all"
                >
                  <span className="font-medium text-sm text-zinc-800 dark:text-zinc-200">
                    {new Date(date).toLocaleDateString('en-US', { 
                      weekday: 'long', 
                      year: 'numeric', 
                      month: 'long', 
                      day: 'numeric' 
                    })}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-600 dark:text-zinc-400">
                      {dateTasks.length} task{dateTasks.length !== 1 ? 's' : ''}
                    </span>
                    <svg 
                      className={`w-4 h-4 text-zinc-600 transition-transform duration-200 ${isCollapsed ? '' : 'rotate-180'}`}
                      fill="currentColor" 
                      viewBox="0 0 20 20"
                    >
                      <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                    </svg>
                  </div>
                </button>
                
                {!isCollapsed && (
                  <div className="p-4 space-y-3">
                    {dateTasks.map((task) => {
                      const isTaskCollapsed = collapsedTaskIds.has(task.id);
                      const taskType = normalizeTaskType(task.type);
                      return (
                      <article key={task.id} className="rounded-xl border border-zinc-200/50 bg-white/70 p-4 backdrop-blur-sm transition-all hover:border-blue-300/50 hover:bg-white/90 hover:shadow-md dark:border-zinc-700/50 dark:bg-zinc-800/40 dark:hover:border-blue-500/30 dark:hover:bg-zinc-800/60">
                        <div className="flex w-full items-center justify-between gap-3">
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <select
                              aria-label={`Change type for ${task.title}`}
                              title="Change task type"
                              value={taskType}
                              onChange={(event) =>
                                void setTaskType(task.id, normalizeTaskType(event.target.value))
                              }
                              disabled={isBusy(task.id)}
                              className={`shrink-0 cursor-pointer rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-50 ${TASK_TYPE_BADGE_CLASSES[taskType]}`}
                            >
                              {TASK_TYPES.map((candidate) => (
                                <option
                                  key={candidate}
                                  value={candidate}
                                  className="bg-white text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
                                >
                                  {TASK_TYPE_LABELS[candidate]}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => toggleTaskCollapse(task.id)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <p className="truncate font-semibold text-zinc-800 dark:text-zinc-100">{task.title}</p>
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleTaskCollapse(task.id)}
                            aria-label={isTaskCollapsed ? "Expand task" : "Collapse task"}
                            className="shrink-0 rounded-lg p-1 text-zinc-600 transition-colors hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-700/50"
                          >
                            <svg
                              className={`h-4 w-4 transition-transform ${isTaskCollapsed ? "" : "rotate-180"}`}
                              fill="currentColor"
                              viewBox="0 0 20 20"
                            >
                              <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                            </svg>
                          </button>
                        </div>

                        {!isTaskCollapsed ? (
                          <>
                        <RichTextDisplay content={task.description} className="mt-2 text-sm text-zinc-600 dark:text-zinc-300" />
                        
                        {/* Subtasks - only for in-progress tasks. PF-06: the rows
                            ride in on the task payload, so no per-task fetch. */}
                        <SubTasks
                          taskId={task.id}
                          taskStatus={task.status}
                          initialSubtasks={task.subtasks}
                        />
                        
                        {task.logNotes ? (
                          <div className="mt-3 rounded-lg border border-blue-200/50 bg-blue-50/50 p-3 dark:border-blue-800/30 dark:bg-blue-900/20">
                            <p className="mb-1 text-sm font-medium text-blue-700 dark:text-blue-400">Notes History:</p>
                            <RichTextDisplay content={task.logNotes} className="text-sm text-zinc-600 dark:text-zinc-300" />
                          </div>
                        ) : null}
                        
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                          <span className="inline-flex items-center rounded-md bg-zinc-100/70 px-2 py-1 text-xs text-zinc-600 dark:bg-zinc-800/70 dark:text-zinc-400">
                            {task.status === "on_hold" ? "Queued" : "Started"}: {formatDateTime(task.startedAt)}
                          </span>
                          <span className="inline-flex items-center rounded-md bg-zinc-100/70 px-2 py-1 text-xs text-zinc-600 dark:bg-zinc-800/70 dark:text-zinc-400">
                            Elapsed: {formatElapsed(task.elapsedSeconds)}
                          </span>
                        </div>
                        
                        {task.status === "in_progress" ? (
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              onClick={() => runAction(task.id, "complete")}
                              disabled={isBusy(task.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-linear-to-r from-emerald-500 to-green-500 px-3 py-1.5 text-sm font-medium text-white shadow-md shadow-emerald-500/30 transition-all hover:shadow-lg hover:shadow-emerald-500/40 disabled:opacity-50"
                            >
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                              </svg>
                              Complete
                            </button>
                            <button
                              onClick={() => runAction(task.id, "hold")}
                              disabled={isBusy(task.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-linear-to-r from-amber-500 to-orange-500 px-3 py-1.5 text-sm font-medium text-white shadow-md shadow-amber-500/30 transition-all hover:shadow-lg hover:shadow-amber-500/40 disabled:opacity-50"
                            >
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                              </svg>
                              Put on Hold
                            </button>
                            <button
                              onClick={() => runAction(task.id, "cancel")}
                              disabled={isBusy(task.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-linear-to-r from-red-700 to-rose-700 px-3 py-1.5 text-sm font-medium text-white shadow-md shadow-red-500/30 transition-all hover:shadow-lg hover:shadow-red-500/40 disabled:opacity-50"
                            >
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                              </svg>
                              Cancel
                            </button>
                            <button
                              onClick={() => setLogNotesTask({ taskId: task.id, notes: "" })}
                              disabled={isBusy(task.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-linear-to-r from-blue-500 to-indigo-500 px-3 py-1.5 text-sm font-medium text-white shadow-md shadow-blue-500/30 transition-all hover:shadow-lg hover:shadow-blue-500/40 disabled:opacity-50"
                            >
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                              </svg>
                              Add Notes
                            </button>
                          </div>
                        ) : null}

                        {task.status === "on_hold" ? (
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              onClick={() => runAction(task.id, "resume")}
                              disabled={isBusy(task.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-linear-to-r from-indigo-500 to-violet-500 px-3 py-1.5 text-sm font-medium text-white shadow-md shadow-indigo-500/30 transition-all hover:shadow-lg hover:shadow-indigo-500/40 disabled:opacity-50"
                            >
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.868v4.264a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v14m7-7H5" className="hidden" />
                              </svg>
                              Start / Resume
                            </button>
                            <button
                              onClick={() => runAction(task.id, "cancel")}
                              disabled={isBusy(task.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-linear-to-r from-red-700 to-rose-700 px-3 py-1.5 text-sm font-medium text-white shadow-md shadow-red-500/30 transition-all hover:shadow-lg hover:shadow-red-500/40 disabled:opacity-50"
                            >
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                              </svg>
                              Cancel
                            </button>
                          </div>
                        ) : null}
                        
                        {task.status !== "in_progress" ? (
                          <>
                            {task.endedAt ? (
                              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                                Ended: {formatDateTime(task.endedAt)}
                              </p>
                            ) : null}
                            {task.completionOutput ? (
                              <div className="mt-3 rounded-lg border border-emerald-200/50 bg-emerald-50/50 p-3 dark:border-emerald-800/30 dark:bg-emerald-900/20">
                                <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400 mb-1">Work Output:</p>
                                <RichTextDisplay content={task.completionOutput} className="text-sm text-zinc-600 dark:text-zinc-300" />
                              </div>
                            ) : null}
                            {task.cancellationReason ? (
                              <div className="mt-3 rounded-lg border border-red-200/50 bg-red-50/50 p-3 dark:border-red-800/30 dark:bg-red-900/20">
                                <p className="text-sm font-medium text-red-700 dark:text-red-400 mb-1">Cancellation Reason:</p>
                                <RichTextDisplay content={task.cancellationReason} className="text-sm text-zinc-600 dark:text-zinc-300" />
                              </div>
                            ) : null}
                            {task.status === "cancelled" ? (
                              <button
                                onClick={() => runAction(task.id, "resume")}
                                disabled={isBusy(task.id)}
                                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/50 bg-white/50 px-3 py-1.5 text-sm font-medium text-zinc-700 transition-all hover:bg-white/80 dark:border-zinc-700/50 dark:bg-zinc-800/50 dark:text-zinc-300 dark:hover:bg-zinc-800/80 disabled:opacity-50"
                              >
                                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                </svg>
                                Resume
                              </button>
                            ) : null}
                          </>
                        ) : null}
                          </>
                        ) : null}
                      </article>
                    )})}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </SectionCard>
    );
  }

  return (
    <div className="space-y-6">
      {/* Create Task Form - Glassmorphism */}
      <form
        onSubmit={createTask}
        className="group relative overflow-hidden rounded-2xl border border-surface-border bg-surface p-6 shadow-xl backdrop-blur-xl transition-all duration-300 hover:shadow-2xl"
      >
        <div className="absolute inset-0 bg-linear-to-br from-blue-500/10 to-indigo-500/10 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
        
        <div className="relative">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-linear-to-br from-blue-500 to-indigo-600 text-white shadow-lg">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
            </div>
            <h2 className="text-lg font-semibold text-zinc-800 dark:text-zinc-100">Create New Task</h2>
          </div>
          
          <div className="space-y-3">
            <label htmlFor={`task-title-${projectId}`} className="sr-only">
              Task title
            </label>
            <input
              id={`task-title-${projectId}`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Task title"
              className="w-full rounded-xl border border-zinc-200/50 bg-white/50 px-4 py-3 text-zinc-900 outline-none transition-all focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100 dark:border-zinc-700/50 dark:bg-zinc-800/50 dark:text-zinc-100 dark:focus:border-blue-500 dark:focus:bg-zinc-800 dark:focus:ring-blue-900/30"
            />
            <fieldset>
              <legend className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                Type
              </legend>
              <div className="flex flex-wrap gap-2">
                {TASK_TYPES.map((candidate) => {
                  const active = createType === candidate;
                  return (
                    <label key={candidate} className="cursor-pointer" title={TASK_TYPE_HINTS[candidate]}>
                      <input
                        type="radio"
                        name={`task-type-${projectId}`}
                        value={candidate}
                        checked={active}
                        onChange={() => setCreateType(candidate)}
                        className="peer sr-only"
                      />
                      <span
                        className={`inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-medium transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 peer-focus-visible:ring-offset-1 ${
                          active
                            ? TASK_TYPE_BADGE_CLASSES[candidate]
                            : "border-zinc-200/60 bg-white/50 text-zinc-600 hover:bg-white dark:border-zinc-700/50 dark:bg-zinc-800/50 dark:text-zinc-400 dark:hover:bg-zinc-800"
                        }`}
                      >
                        {TASK_TYPE_LABELS[candidate]}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="rounded-xl border border-zinc-200/50 bg-white/50 p-1 dark:border-zinc-700/50 dark:bg-zinc-800/50">
              <RichTextEditor
                                value={description}
                onChange={setDescription}
                placeholder="Description (optional)"
              />
            </div>
            <button
              type="submit"
              disabled={!title.trim() || isBusy(CREATE_KEY)}
              className="rounded-xl bg-linear-to-r from-blue-700 to-indigo-700 px-6 py-2.5 font-medium text-white shadow-lg shadow-blue-500/30 transition-all hover:shadow-xl hover:shadow-blue-500/40 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
            >
              Create Task
            </button>
          </div>
        </div>
      </form>

      {/* MF-05 opt-in search: typing here switches the board from the full
          server-rendered list to the paged /api/tasks contract; clearing it
          returns to the default no-paging view. */}
      <div className="rounded-2xl border border-surface-border bg-surface p-4 shadow-xl backdrop-blur-xl">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch(searchInput);
          }}
        >
          <label htmlFor={`task-search-${projectId}`} className="sr-only">
            Search tasks by title
          </label>
          <input
            id={`task-search-${projectId}`}
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search tasks by title…"
            className="min-w-0 flex-1 rounded-xl border border-zinc-200/50 bg-white/50 px-3 py-2 text-sm text-zinc-900 outline-none transition-all placeholder:text-zinc-400 focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100 dark:border-zinc-700/50 dark:bg-zinc-800/50 dark:text-zinc-100 dark:focus:border-blue-500 dark:focus:bg-zinc-800 dark:focus:ring-blue-900/30"
            disabled={browsing}
          />
          <label htmlFor={`task-type-filter-${projectId}`} className="sr-only">
            Filter tasks by type
          </label>
          <select
            id={`task-type-filter-${projectId}`}
            value={typeFilter}
            onChange={(event) =>
              changeTypeFilter(
                event.target.value === "all" ? "all" : normalizeTaskType(event.target.value),
              )
            }
            disabled={browsing}
            className="rounded-xl border border-zinc-200/50 bg-white/50 px-3 py-2 text-sm text-zinc-900 outline-none transition-all focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100 disabled:opacity-50 dark:border-zinc-700/50 dark:bg-zinc-800/50 dark:text-zinc-100 dark:focus:border-blue-500 dark:focus:bg-zinc-800 dark:focus:ring-blue-900/30"
          >
            <option value="all">All types</option>
            {TASK_TYPES.map((candidate) => (
              <option key={candidate} value={candidate}>
                {TASK_TYPE_LABELS[candidate]}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={browsing || !searchInput.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-linear-to-r from-blue-700 to-indigo-700 px-4 py-2 text-sm font-medium text-white shadow-md shadow-blue-500/30 transition-all hover:shadow-lg hover:shadow-blue-500/40 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
          >
            Search
          </button>
          {activeFilters !== null || searchInput.trim() !== "" || typeFilter !== "all" ? (
            <button
              type="button"
              onClick={clearFilters}
              disabled={browsing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200/50 bg-white/50 px-4 py-2 text-sm font-medium text-zinc-700 transition-all hover:bg-white/80 dark:border-zinc-700/50 dark:bg-zinc-800/50 dark:text-zinc-300 dark:hover:bg-zinc-800/80 disabled:opacity-50"
            >
              Clear
            </button>
          ) : null}
        </form>
        {browse && activeFilters ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-zinc-600 dark:text-zinc-400">
            <span>
              {browse.tasks.length} match{browse.tasks.length === 1 ? "" : "es"}
              {activeFilters.term ? ` for “${activeFilters.term}”` : ""}
              {activeFilters.type !== "all"
                ? ` · ${TASK_TYPE_LABELS[activeFilters.type]}`
                : ""}
            </span>
            {browse.nextCursor ? (
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={browsing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200/60 bg-blue-50/60 px-3 py-1.5 text-xs font-medium text-blue-700 transition-all hover:bg-blue-100/70 disabled:opacity-50 dark:border-blue-800/40 dark:bg-blue-900/20 dark:text-blue-300 dark:hover:bg-blue-900/30"
              >
                {browsing ? "Loading…" : "Load more"}
              </button>
            ) : null}
          </div>
        ) : null}
        {browse && browse.tasks.length === 0 && !browsing ? (
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            No tasks in this project match the filter.
          </p>
        ) : null}
        {browseError ? (
          <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
            {browseError}
          </p>
        ) : null}
      </div>

      {error ? <StatusBanner tone="error">{error}</StatusBanner> : null}

      {renderTaskSection("In Progress", inProgress, false)}
      {renderTaskSection("On Hold / In Review", onHold, false)}
      {renderTaskSection("Completed and Cancelled", finished, true)}
      
      {/* Mount-only rendering resets each modal draft when it reopens (UX-01). */}
      {modalAction ? (
        <TaskActionModal
          isOpen
          onClose={() => setModalAction(null)}
          onConfirm={handleModalConfirm}
          title={modalAction.type === "complete" ? "Complete Task" : "Cancel Task"}
          placeholder={
            modalAction.type === "complete"
              ? "Describe work performed and any outputs..."
              : "Reason for cancelling this task..."
          }
          confirmText={modalAction.type === "complete" ? "Complete" : "Cancel"}
          loading={modalLoading}
          error={modalError}
        />
      ) : null}

      {logNotesTask ? (
        <LogNotesModal
          isOpen
          onClose={() => setLogNotesTask(null)}
          onConfirm={handleLogNotes}
          initialNotes={logNotesTask.notes}
          loading={isBusy(logNotesTask.taskId)}
          error={logNotesError}
        />
      ) : null}
    </div>
  );
}
