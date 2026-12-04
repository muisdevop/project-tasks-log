import { SidebarLayout } from "@/components/sidebar";
import { CopyButton } from "@/components/copy-button";
import { Card, PageHeader } from "@/components/ui/card";
import { StatusBanner } from "@/components/ui/status-banner";
import { getSessionUsername } from "@/lib/session";
import { redirect } from "next/navigation";
import Link from "next/link";

const CLIENT_CONFIG = `{
  "mcpServers": {
    "gid-task-flow": {
      "command": "node",
      "args": ["/absolute/path/to/project-tasks-log/mcp/server.mjs"],
      "env": {
        "GID_API_BASE_URL": "http://127.0.0.1:3000",
        "GID_API_TOKEN": "gid_paste_your_token_here"
      }
    }
  }
}`;

const WRITE_CONFIG = `{
  "mcpServers": {
    "gid-task-flow": {
      "command": "node",
      "args": ["/absolute/path/to/project-tasks-log/mcp/server.mjs"],
      "env": {
        "GID_API_BASE_URL": "http://127.0.0.1:3000",
        "GID_API_TOKEN": "gid_paste_your_write_token_here",
        "GID_MCP_ALLOW_WRITES": "1"
      }
    }
  }
}`;

const RUN_COMMAND = `GID_API_BASE_URL=http://127.0.0.1:3000 \\
GID_API_TOKEN=gid_paste_your_token_here \\
node mcp/server.mjs`;

const READ_TOOLS: Array<[string, string]> = [
  ["health", "Unauthenticated liveness check for the app."],
  ["list_jobs / get_job", "Jobs and their work schedule."],
  ["list_projects / get_project", "Projects, optionally filtered by job."],
  ["list_tasks", "Tasks for a project or job; filter by status, type, text, and page with a cursor."],
  ["list_subtasks", "Subtasks of a task."],
  ["list_break_types", "Break types configured on a job."],
  ["list_attendance", "Attendance rows; a date window uses from/to."],
  ["get_stats / get_profile / get_report_titles", "Dashboard totals and settings the agent may need for context."],
  ["export_data", "Raw JSON dump of the time log, optionally for one job."],
];

const WRITE_TOOLS: Array<[string, string]> = [
  ["create_task", "Create an issue/bug/improvement/feature/chore; type defaults to issue."],
  ["update_task", "complete, cancel, hold, resume, log notes, or relabel a type. The id goes in the body."],
  ["hard_delete_task", "Irreversible delete; requires an explicit confirm argument."],
  ["create_job / update_job", "Create a job or change its name and work schedule."],
  ["create_project / update_project", "Create a project or move/rename it."],
  ["create_subtask / update_subtask / delete_subtask", "Subtask CRUD on an in-progress task."],
  ["create_break_type / log_break", "Configure breaks or record a finished one."],
  ["check_in / check_out", "Open or close attendance."],
];

function StepNumber({ n }: { n: number }) {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-violet-600 to-purple-700 text-sm font-semibold text-white shadow-md">
      {n}
    </span>
  );
}

function CodeBlock({ title, code }: { title: string; code: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2">
        <span className="font-mono text-xs text-zinc-400">{title}</span>
        <CopyButton value={code} />
      </div>
      <pre className="overflow-x-auto p-4 text-xs leading-relaxed text-zinc-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default async function McpGuidePage() {
  const username = await getSessionUsername();
  if (!username) {
    redirect("/login");
  }

  return (
    <SidebarLayout username={username}>
      <div className="mx-auto w-full max-w-3xl">
        <Link
          href="/settings"
          className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back to settings
        </Link>

        <PageHeader
          level={1}
          className="mb-8 mt-4"
          title="Connect an MCP agent"
          titleClassName="text-3xl font-bold bg-linear-to-r from-violet-700 to-purple-700 bg-clip-text text-transparent dark:from-violet-400 dark:to-purple-400"
          description="The repository ships a dependency-free Model Context Protocol server at mcp/server.mjs. It runs on the machine where your agent lives and talks to this app over HTTP with a scoped token — no extra install, no database driver, and read-only unless you opt in."
        />

        <div className="space-y-6">
          <Card className="p-6">
            <div className="flex items-start gap-3">
              <StepNumber n={1} />
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Create a token
                </h2>
                <p className="mt-1 text-sm text-muted dark:text-zinc-400">
                  Open{" "}
                  <Link href="/settings/api-tokens" className="font-medium text-blue-700 underline dark:text-blue-300">
                    Settings → API Tokens
                  </Link>{" "}
                  and create one. Start with a <strong>read</strong> token: it can only issue GET
                  requests. A <strong>write</strong> token is needed only for the tools that change
                  data. The plaintext is shown once; paste it into the client config below, not into
                  a chat.
                </p>
                <StatusBanner tone="info" className="mt-3">
                  Give the token a name that identifies the agent and, if you like, an expiry date.
                  Revoking it takes effect immediately — no restart of the MCP server is required.
                </StatusBanner>
              </div>
            </div>
          </Card>

          <Card className="p-6">
            <div className="flex items-start gap-3">
              <StepNumber n={2} />
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Point your client at the server
                </h2>
                <p className="mt-1 text-sm text-muted dark:text-zinc-400">
                  Add an entry to your MCP client&apos;s server configuration (Claude Desktop:
                  Settings → Developer → Edit Config). Use the absolute path to this repository and
                  the URL where the app is reachable.
                </p>
                <div className="mt-3">
                  <CodeBlock title="mcpServers config — read-only" code={CLIENT_CONFIG} />
                </div>
                <p className="mt-3 text-xs text-muted dark:text-zinc-400">
                  Prefer a terminal? Run the server directly; it speaks newline-delimited JSON-RPC
                  on stdin/stdout.
                </p>
                <div className="mt-2">
                  <CodeBlock title="Run from a checkout" code={RUN_COMMAND} />
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-6">
            <div className="flex items-start gap-3">
              <StepNumber n={3} />
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Ask the agent to read the board
                </h2>
                <p className="mt-1 text-sm text-muted dark:text-zinc-400">
                  Restart the client so it picks up the new server, then try prompts that map onto
                  the read tools:
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-700 dark:text-zinc-300">
                  <li>“List my jobs, then show the projects in the first one.”</li>
                  <li>“On project 4, which tasks are on hold? Group them by type.”</li>
                  <li>“Summarise this week&apos;s completed tasks and their elapsed time.”</li>
                </ul>
              </div>
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Enabling writes
            </h2>
            <p className="mt-1 text-sm text-muted dark:text-zinc-400">
              Writes need <strong>both</strong> switches: the environment gate in the client config
              exposes the tools, and a <code className="rounded bg-zinc-100 px-1 py-0.5 text-xs dark:bg-zinc-800">write</code>{" "}
              token authorises the call. A read token still gets a 403 even with the gate open.
            </p>
            <div className="mt-3">
              <CodeBlock title="mcpServers config — write mode" code={WRITE_CONFIG} />
            </div>
            <StatusBanner tone="warning" className="mt-3">
              Every write carries an <code>Idempotency-Key</code> so a retry does not double-apply.
              Destructive tools additionally require an explicit confirm argument. Keep write
              tokens only on agents you trust to change the time log.
            </StatusBanner>
          </Card>

          <Card className="p-6">
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Tool inventory</h2>
            <p className="mt-1 text-sm text-muted dark:text-zinc-400">
              Read tools are always advertised. Write tools appear only when{" "}
              <code className="rounded bg-zinc-100 px-1 py-0.5 text-xs dark:bg-zinc-800">
                GID_MCP_ALLOW_WRITES=1
              </code>{" "}
              is set.
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <caption className="sr-only">Read-only MCP tools</caption>
                <thead>
                  <tr className="border-b border-zinc-200/70 text-xs uppercase tracking-wide text-muted dark:border-zinc-700/60 dark:text-zinc-400">
                    <th scope="col" className="py-2 pr-4 font-semibold">Read tools</th>
                    <th scope="col" className="py-2 font-semibold">What it does</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-700/50">
                  {READ_TOOLS.map(([tool, description]) => (
                    <tr key={tool}>
                      <td className="py-2 pr-4 align-top font-mono text-xs text-zinc-800 dark:text-zinc-200">
                        {tool}
                      </td>
                      <td className="py-2 text-zinc-700 dark:text-zinc-300">{description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <caption className="sr-only">MCP tools that change data</caption>
                <thead>
                  <tr className="border-b border-zinc-200/70 text-xs uppercase tracking-wide text-muted dark:border-zinc-700/60 dark:text-zinc-400">
                    <th scope="col" className="py-2 pr-4 font-semibold">Write tools (opt-in)</th>
                    <th scope="col" className="py-2 font-semibold">What it does</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-700/50">
                  {WRITE_TOOLS.map(([tool, description]) => (
                    <tr key={tool}>
                      <td className="py-2 pr-4 align-top font-mono text-xs text-zinc-800 dark:text-zinc-200">
                        {tool}
                      </td>
                      <td className="py-2 text-zinc-700 dark:text-zinc-300">{description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Security and limits
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-zinc-700 dark:text-zinc-300">
              <li>
                The token travels in the <code>Authorization</code> header only. The MCP server
                never accepts it as a tool argument, never echoes it, and redacts it from errors.
              </li>
              <li>
                The server cannot mint tokens. Token management and the admin audit feed are
                cookie-session only, so a leaked token cannot extend its own access.
              </li>
              <li>
                Each token is limited to 120 requests per minute (429 with <code>Retry-After</code>).
              </li>
              <li>
                Idempotency is best-effort and in-process: it covers near-immediate retries but not
                a restarted server or multiple replicas.
              </li>
              <li>
                The MCP server runs beside your agent, not inside the app container. If the app runs
                in Docker, point <code>GID_API_BASE_URL</code> at the published host/port.
              </li>
              <li>
                PDF export and settings/profile mutations are deliberately not exposed — use the
                browser for those.
              </li>
            </ul>
            <p className="mt-4 text-sm text-muted dark:text-zinc-400">
              The full endpoint-by-endpoint reference, including request bodies and the idempotency
              caveats, is in <code className="rounded bg-zinc-100 px-1 py-0.5 text-xs dark:bg-zinc-800">mcp/README.md</code>{" "}
              in the repository.
            </p>
          </Card>

          <Card className="p-6">
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Troubleshooting</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <div>
                <dt className="font-medium text-zinc-900 dark:text-zinc-100">
                  The server exits immediately
                </dt>
                <dd className="text-zinc-700 dark:text-zinc-300">
                  <code>GID_API_TOKEN</code> is required. Check that the token string is complete and
                  that no shell quoting stripped it.
                </dd>
              </div>
              <div>
                <dt className="font-medium text-zinc-900 dark:text-zinc-100">
                  401 or “token rejected”
                </dt>
                <dd className="text-zinc-700 dark:text-zinc-300">
                  The token was revoked or expired, or it belongs to a different install. Mint a new
                  one in Settings → API Tokens.
                </dd>
              </div>
              <div>
                <dt className="font-medium text-zinc-900 dark:text-zinc-100">
                  403 “This API token is read-only.”
                </dt>
                <dd className="text-zinc-700 dark:text-zinc-300">
                  The client enabled writes but the token&apos;s scope is <code>read</code>. Create a{" "}
                  <code>write</code> token for that agent.
                </dd>
              </div>
              <div>
                <dt className="font-medium text-zinc-900 dark:text-zinc-100">
                  Write tools are missing from the list
                </dt>
                <dd className="text-zinc-700 dark:text-zinc-300">
                  Set <code>GID_MCP_ALLOW_WRITES=1</code> in the client&apos;s <code>env</code> and
                  restart the client or server.
                </dd>
              </div>
              <div>
                <dt className="font-medium text-zinc-900 dark:text-zinc-100">
                  Connection refused
                </dt>
                <dd className="text-zinc-700 dark:text-zinc-300">
                  <code>GID_API_BASE_URL</code> must point at a reachable instance of this app —
                  including the port, and from the same network namespace when either side runs in
                  a container.
                </dd>
              </div>
            </dl>
          </Card>
        </div>
      </div>
    </SidebarLayout>
  );
}
