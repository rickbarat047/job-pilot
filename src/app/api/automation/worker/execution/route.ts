import { NextResponse } from "next/server";
import { verifyWorkerToken } from "@/lib/worker-auth";
import { buildExecutionBody } from "@/lib/worker-execution";
import { affectedRows, run } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TABLE = "worker_dispatch_outbox";

export async function POST(request: Request) {
  try {
    if (!verifyWorkerToken(request)) {
      return NextResponse.json({ error: "Invalid worker token." }, { status: 401 });
    }

    const raw = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const body = buildExecutionBody(raw);

    // A run id is the only safe correlation key. Without one, record nothing
    // and report the failure so the worker does not mistake a silent drop for
    // a persisted execution state.
    if (!body.workflowRunId) {
      return NextResponse.json(
        { ok: false, updated: 0, error: "Workflow run id is required." },
        { status: 422 },
      );
    }

    const now = body.completedAt ?? body.startedAt ?? new Date().toISOString();
    const result = await run(
      `UPDATE ${TABLE}
          SET workflow_run_id = ?, execution_status = ?, tasks_processed = ?,
              tasks_succeeded = ?, tasks_failed = ?, error_category = ?,
              updated_at = ?
        WHERE workflow_run_id = ?`,
      [
        body.workflowRunId,
        body.executionStatus,
        body.tasksProcessed,
        body.tasksSucceeded,
        body.tasksFailed,
        body.errorCategory,
        now,
        body.workflowRunId,
      ],
    );

    const updated = affectedRows(result);
    // Zero matches means the run id was never stored on an outbox row. That
    // is a correlation failure, not a successfully recorded execution.
    if (updated === 0) {
      return NextResponse.json(
        { ok: false, updated: 0, error: "Workflow run was not found in the dispatch outbox." },
        { status: 409 },
      );
    }

    return NextResponse.json({ ok: true, updated });
  } catch {
    return NextResponse.json({ error: "Unable to record worker execution." }, { status: 400 });
  }
}
