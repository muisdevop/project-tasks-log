import { SidebarLayout } from "@/components/sidebar";
import { PasswordChangeForm } from "@/components/password-change-form";
import { UserProfileForm } from "@/components/user-profile-form";
import { ReportTitleOptionsManager } from "@/components/report-title-options-manager";
import { PageHeader, Card } from "@/components/ui/card";
import { StatusBanner } from "@/components/ui/status-banner";
import { prisma } from "@/lib/prisma";
import { ensureSettingsRow } from "@/lib/auth";
import { getSessionUsername } from "@/lib/session";
import { redirect } from "next/navigation";
import Link from "next/link";

export default async function SettingsPage() {
  const username = await getSessionUsername();
  if (!username) {
    redirect("/login");
  }

  // ST-02: the settings row is guaranteed by the shared bootstrap helper (also
  // used at startup), so this page can no longer race a missing row.
  await ensureSettingsRow();

  const [profile] = await prisma.$queryRaw<
    Array<{
      fullName: string | null;
      email: string | null;
      title: string | null;
      bio: string | null;
    }>
  >`SELECT "fullName", "email", "title", "bio" FROM "UserSettings" WHERE "id" = 1 LIMIT 1`;

  return (
    <SidebarLayout username={username}>
      <div className="mx-auto w-full max-w-2xl">
        <PageHeader
          level={1}
          className="mb-8"
          title="Account Settings"
          titleClassName="text-3xl font-bold bg-linear-to-r from-blue-700 to-indigo-700 bg-clip-text text-transparent dark:from-blue-400 dark:to-indigo-400"
          description="Manage your account security and preferences"
        />

        <div className="space-y-6">
          <UserProfileForm
            initial={{
              fullName: profile?.fullName ?? "",
              email: profile?.email ?? "",
              title: profile?.title ?? "",
              bio: profile?.bio ?? "",
            }}
          />

          <ReportTitleOptionsManager />

          {/* Password Change */}
          <PasswordChangeForm />

          <Card className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-violet-500 to-purple-600 text-white shadow-lg">
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M15 7a3 3 0 11-6 0 3 3 0 016 0zM12 10v10m-4 0h8m-8-4h8"
                    />
                  </svg>
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                    API Tokens &amp; agent access
                  </h2>
                  <p className="mt-1 max-w-md text-sm text-muted dark:text-zinc-400">
                    Scoped, revocable credentials for the MCP server, scripts and other agents.
                    Read-only is the default; the plaintext is shown once at creation.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/settings/api-tokens"
                  className="inline-flex items-center gap-1 rounded-xl bg-linear-to-r from-violet-600 to-purple-700 px-4 py-2 text-sm font-medium text-white shadow-md shadow-violet-500/30 transition-all hover:shadow-lg hover:shadow-violet-500/40"
                >
                  Manage tokens
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
                <Link
                  href="/settings/mcp"
                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-300/70 bg-white/60 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-white dark:border-zinc-600/60 dark:bg-zinc-800/60 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  MCP guide
                </Link>
              </div>
            </div>
          </Card>

          <StatusBanner tone="info">
            <span className="font-semibold">Work Schedule &amp; Breaks</span>
            <span className="block">
              Work schedules and break rules are now managed per-job. Visit the{" "}
              <Link href="/jobs" className="font-medium underline">
                Jobs page
              </Link>{" "}
              to configure work hours and breaks for each job.
            </span>
          </StatusBanner>
        </div>
      </div>
    </SidebarLayout>
  );
}
