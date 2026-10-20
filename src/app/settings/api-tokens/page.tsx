import { SidebarLayout } from "@/components/sidebar";
import { ApiTokensManager } from "@/components/api-tokens-manager";
import { PageHeader } from "@/components/ui/card";
import { StatusBanner } from "@/components/ui/status-banner";
import { prisma } from "@/lib/prisma";
import { toApiTokenView } from "@/lib/api-tokens";
import { getSessionUsername } from "@/lib/session";
import { redirect } from "next/navigation";
import Link from "next/link";

export default async function ApiTokensPage() {
  const username = await getSessionUsername();
  if (!username) {
    redirect("/login");
  }

  const rows = await prisma.apiToken.findMany({ orderBy: { createdAt: "desc" } });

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
          title="API Tokens"
          titleClassName="text-3xl font-bold bg-linear-to-r from-violet-700 to-purple-700 bg-clip-text text-transparent dark:from-violet-400 dark:to-purple-400"
          description="Scoped machine credentials for the MCP server and any script or agent you run against this app. The plaintext is shown once, on creation."
        />

        <StatusBanner tone="info" className="mb-6">
          Connecting an agent? The{" "}
          <Link href="/settings/mcp" className="font-medium underline">
            MCP connection guide
          </Link>{" "}
          has copyable client configuration, the tool inventory and troubleshooting.
        </StatusBanner>

        <ApiTokensManager initialTokens={rows.map((row) => toApiTokenView(row))} />
      </div>
    </SidebarLayout>
  );
}
