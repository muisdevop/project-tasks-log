-- GitHub-style work classification for tasks (issue/bug/improvement/feature/chore).
-- SQLite has no enum type: the Prisma enum is a TEXT column with a constant default.
ALTER TABLE "Task" ADD COLUMN "type" TEXT NOT NULL DEFAULT 'issue';
