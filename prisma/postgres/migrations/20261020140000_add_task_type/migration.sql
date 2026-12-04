-- GitHub-style work classification for tasks (issue/bug/improvement/feature/chore).
CREATE TYPE "TaskType" AS ENUM ('issue', 'bug', 'improvement', 'feature', 'chore');
ALTER TABLE "Task" ADD COLUMN "type" "TaskType" NOT NULL DEFAULT 'issue';
