import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { getAutomationOverview } from "@/lib/repositories";
import { enqueueTask, processAutomationTasks, retryTask, type AutomationTaskType } from "@/lib/automation";

// Task types a user may enqueue directly. "browser-apply" is internal: it is
// created only by the explicit submit flow after a draft has been approved,
// never by a client asking for it.
const USER_ENQUEUEABLE_TYPES: AutomationTaskType[] = [
  "discovery",
  "verify-jobs",
  "career-page-check",
  "daily-digest",
  "auto-apply",
];

export async function GET() {
  try {
    const user = await requireApiUser();
    return NextResponse.json(await getAutomationOverview(user.id));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unauthorized" }, { status: 401 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireApiUser();
    const body = await request.json().catch(() => ({}));
    if (body.action === "run") {
      const result = await processAutomationTasks(user.id, 6);
      return NextResponse.json(result);
    }
    if (body.action === "enqueue") {
      const type = typeof body.type === "string" ? body.type : "discovery";
      if (!USER_ENQUEUEABLE_TYPES.includes(type as AutomationTaskType)) {
        return NextResponse.json({ error: `Task type "${type}" cannot be enqueued directly.` }, { status: 400 });
      }
      const payload = body.payload && typeof body.payload === "object" && !Array.isArray(body.payload) ? body.payload : {};
      const priority = Number.isInteger(body.priority) ? Math.min(10, Math.max(1, body.priority)) : 5;
      const id = await enqueueTask(user.id, type as AutomationTaskType, payload, priority);
      return NextResponse.json({ id });
    }
    if (body.action === "retry" && body.taskId) {
      await retryTask(user.id, body.taskId);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to update automation." }, { status: 400 });
  }
}
