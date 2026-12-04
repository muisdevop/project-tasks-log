"use client";

import { useState } from "react";
import { Card, PageHeader } from "@/components/ui/card";
import { StatusBanner } from "@/components/ui/status-banner";
import { useApiMutation, useKeyedApiMutation } from "@/hooks/use-api-mutation";
import { copyText } from "@/lib/clipboard";

/**
 * AI-02 UI: the operator's half of the token contract. Minting is the only
 * moment the plaintext exists outside the client's clipboard, so the revealed
 * secret stays on screen until the operator dismisses it by hand — it is never
 * re-fetched, and a refresh of the page cannot bring it back.
 */
export type ApiTokenRow = {
  id: number;
  name: string;
  scope: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  active: boolean;
};

type TokenState = "active" | "expired" | "revoked";

const STATE_LABELS: Record<TokenState, string> = {
  active: "Active",
  expired: "Expired",
  revoked: "Revoked",
};

const STATE_CLASSES: Record<TokenState, string> = {
  active:
    "border-emerald-200/60 bg-emerald-50 text-emerald-700 dark:border-emerald-800/40 dark:bg-emerald-900/20 dark:text-emerald-300",
  expired:
    "border-amber-200/60 bg-amber-50 text-amber-700 dark:border-amber-800/40 dark:bg-amber-900/20 dark:text-amber-300",
  revoked:
    "border-zinc-300/60 bg-zinc-100 text-zinc-600 dark:border-zinc-600/40 dark:bg-zinc-800/60 dark:text-zinc-400",
};

function tokenState(token: ApiTokenRow): TokenState {
  if (token.revokedAt) return "revoked";
  return token.active ? "active" : "expired";
}

function formatWhen(value: string | null): string {
  return value ? new Date(value).toLocaleString() : "—";
}

export function ApiTokensManager({ initialTokens }: { initialTokens: ApiTokenRow[] }) {
  const [tokens, setTokens] = useState<ApiTokenRow[]>(initialTokens);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<"read" | "write">("read");
  const [expires, setExpires] = useState("");
  const [revealed, setRevealed] = useState<{ plaintext: string; warning: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  const { mutate: mint, pending: minting, error: mintError } = useApiMutation();
  const {
    mutate: revoke,
    isBusy,
    error: revokeError,
  } = useKeyedApiMutation<number>();

  async function onMint(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCopied(false);

    const when = expires ? new Date(expires) : null;
    if (when && Number.isNaN(when.getTime())) {
      return;
    }

    await mint("/api/tokens", {
      method: "POST",
      body: {
        name: name.trim(),
        scope,
        ...(when ? { expiresAt: when.toISOString() } : {}),
      },
      fallbackError: "Failed to create API token.",
      // The list below is the local source of truth while this page is open;
      // a router refresh would repaint server props the state no longer reads.
      refresh: false,
      onSuccess: (data) => {
        const payload = data as {
          token: ApiTokenRow;
          plaintext: string;
          warning?: string;
        };
        setTokens((prev) => [payload.token, ...prev]);
        setRevealed({
          plaintext: payload.plaintext,
          warning: payload.warning ?? "Copy this token now. It cannot be retrieved again.",
        });
        setName("");
        setExpires("");
        setScope("read");
      },
    });
  }

  async function onCopy() {
    if (!revealed) return;
    setCopied(await copyText(revealed.plaintext));
  }

  async function onRevoke(token: ApiTokenRow) {
    await revoke(token.id, `/api/tokens?id=${token.id}`, {
      method: "DELETE",
      fallbackError: "Failed to revoke API token.",
      refresh: false,
      onSuccess: (data) => {
        const updated = (data as { token: ApiTokenRow }).token;
        setTokens((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
        setConfirmingId(null);
      },
    });
  }

  const activeCount = tokens.filter((token) => tokenState(token) === "active").length;

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <PageHeader
          level={2}
          title="Create a token"
          iconClassName="bg-linear-to-br from-violet-500 to-purple-600"
          icon={
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 7a3 3 0 11-6 0 3 3 0 016 0zM12 10v10m-4 0h8m-8-4h8"
              />
            </svg>
          }
          description="Machine credentials for the MCP server, scripts and other agents. They work alongside the browser session and can be revoked at any time."
        />

        <form onSubmit={onMint} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="token-name" className="field-label">
                Token name
              </label>
              <input
                id="token-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                minLength={3}
                maxLength={60}
                placeholder="e.g. Claude Desktop"
                className="field-input"
              />
              <p className="mt-1 text-xs text-muted dark:text-zinc-400">
                A label you will recognise in the list below. 3–60 characters.
              </p>
            </div>

            <div>
              <label htmlFor="token-scope" className="field-label">
                Scope
              </label>
              <select
                id="token-scope"
                value={scope}
                onChange={(event) => setScope(event.target.value === "write" ? "write" : "read")}
                className="field-input"
              >
                <option value="read">Read only — safe default</option>
                <option value="write">Read + write — can change tasks</option>
              </select>
              <p className="mt-1 text-xs text-muted dark:text-zinc-400">
                Read tokens are limited to GET requests. Grant write only to an agent you trust
                to change the time log.
              </p>
            </div>
          </div>

          <div className="sm:max-w-xs">
            <label htmlFor="token-expiry" className="field-label">
              Expires (optional)
            </label>
            <input
              id="token-expiry"
              type="datetime-local"
              value={expires}
              onChange={(event) => setExpires(event.target.value)}
              className="field-input"
            />
            <p className="mt-1 text-xs text-muted dark:text-zinc-400">
              Leave empty for a token that does not expire.
            </p>
          </div>

          <button
            type="submit"
            disabled={minting || name.trim().length < 3}
            className="rounded-xl bg-linear-to-r from-violet-600 to-purple-700 px-5 py-2.5 text-sm font-medium text-white shadow-lg shadow-violet-500/30 transition-all hover:shadow-xl hover:shadow-violet-500/40 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
          >
            {minting ? "Creating…" : "Create token"}
          </button>
        </form>

        {mintError ? <StatusBanner tone="error" className="mt-4">{mintError}</StatusBanner> : null}

        {revealed ? (
          <div className="mt-5 rounded-xl border border-amber-300/50 bg-amber-50/80 p-4 dark:border-amber-500/30 dark:bg-amber-900/20">
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              New token — copy it now
            </p>
            <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">{revealed.warning}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input
                readOnly
                value={revealed.plaintext}
                aria-label="New API token"
                onFocus={(event) => event.currentTarget.select()}
                className="min-w-0 flex-1 rounded-lg border border-amber-300/60 bg-white/80 px-3 py-2 font-mono text-xs text-zinc-900 dark:border-amber-700/40 dark:bg-zinc-900/70 dark:text-zinc-100"
              />
              <button
                type="button"
                onClick={() => void onCopy()}
                className="rounded-lg border border-amber-300/60 bg-white/70 px-3 py-2 text-xs font-medium text-amber-900 transition-colors hover:bg-white dark:border-amber-700/40 dark:bg-zinc-800/70 dark:text-amber-200 dark:hover:bg-zinc-800"
              >
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={() => setRevealed(null)}
                className="rounded-lg px-3 py-2 text-xs font-medium text-amber-900 underline-offset-2 hover:underline dark:text-amber-200"
              >
                I have saved it
              </button>
            </div>
          </div>
        ) : null}
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 px-6 py-4 dark:border-zinc-700/60">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Your tokens</h2>
            <p className="mt-0.5 text-sm text-muted dark:text-zinc-400">
              {tokens.length === 0
                ? "No tokens yet."
                : `${activeCount} active of ${tokens.length} total.`}
            </p>
          </div>
        </div>

        {revokeError ? (
          <div className="px-6 pt-4">
            <StatusBanner tone="error">{revokeError}</StatusBanner>
          </div>
        ) : null}

        {tokens.length === 0 ? (
          <p className="px-6 py-8 text-sm text-muted dark:text-zinc-400">
            Create the first token above when you are ready to connect an agent.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-200/70 dark:divide-zinc-700/60">
            {tokens.map((token) => {
              const state = tokenState(token);
              const confirming = confirmingId === token.id;
              return (
                <li key={token.id} className="px-6 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
                          {token.name}
                        </p>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${STATE_CLASSES[state]}`}
                        >
                          {STATE_LABELS[state]}
                        </span>
                        <span className="rounded-full border border-zinc-200/70 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:border-zinc-700/60 dark:bg-zinc-800/60 dark:text-zinc-300">
                          {token.scope === "write" ? "Read + write" : "Read only"}
                        </span>
                      </div>
                      <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted dark:text-zinc-400">
                        <div>
                          <dt className="inline">Created </dt>
                          <dd className="inline">{formatWhen(token.createdAt)}</dd>
                        </div>
                        <div>
                          <dt className="inline">Last used </dt>
                          <dd className="inline">{formatWhen(token.lastUsedAt)}</dd>
                        </div>
                        <div>
                          <dt className="inline">Expires </dt>
                          <dd className="inline">{token.expiresAt ? formatWhen(token.expiresAt) : "Never"}</dd>
                        </div>
                        {token.revokedAt ? (
                          <div>
                            <dt className="inline">Revoked </dt>
                            <dd className="inline">{formatWhen(token.revokedAt)}</dd>
                          </div>
                        ) : null}
                      </dl>
                    </div>

                    {state === "active" ? (
                      <button
                        type="button"
                        onClick={() => setConfirmingId(token.id)}
                        disabled={isBusy(token.id) || confirming}
                        className="rounded-lg border border-red-200/70 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 dark:border-red-800/40 dark:bg-red-900/20 dark:text-red-300 dark:hover:bg-red-900/30"
                      >
                        Revoke
                      </button>
                    ) : null}
                  </div>

                  {confirming ? (
                    <div className="mt-3 rounded-xl border border-red-200/70 bg-red-50/70 p-3 dark:border-red-800/40 dark:bg-red-900/20">
                      <p className="text-sm text-red-800 dark:text-red-200">
                        Revoke “{token.name}”? Any agent using it stops working immediately. This
                        cannot be undone.
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void onRevoke(token)}
                          disabled={isBusy(token.id)}
                          className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-red-800 disabled:opacity-50"
                        >
                          {isBusy(token.id) ? "Revoking…" : "Yes, revoke"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingId(null)}
                          disabled={isBusy(token.id)}
                          className="rounded-lg border border-zinc-300/70 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600/60 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                        >
                          Keep it
                        </button>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
