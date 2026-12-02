import { NextResponse } from "next/server";
import { updateWorkerHeartbeat, workerStatusSnapshot } from "@/lib/automation";
import { isWorkerDispatchConfigured } from "@/lib/worker-dispatch";
import { deriveOutboxAwareWorkerState } from "@/app/api/health/route";
import { verifyWorkerToken } from "@/lib/worker-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One snapshot keeps online/recentlySeen/processing consistent for a single
// response; the legacy fields (status, lastHeartbeat, online, meta) are kept
// for existing consumers. The unified state is additive and never hides a
// dispatch or execution failure behind a stale heartbeat.
export async function GET() {
  const snapshot = await workerStatusSnapshot();
  // Same read + derivation as /api/health: an unreadable outbox is reported as
  // outbox_unavailable instead of being collapsed into a healthy idle worker.
  const derived = await deriveOutboxAwareWorkerState({
    dispatchConfigured: isWorkerDispatchConfigured(),
    heartbeat: snapshot,
  });
  return NextResponse.json({
    status: snapshot.online ? snapshot.status : "offline",
    lastHeartbeat: snapshot.lastHeartbeat,
    online: snapshot.online,
    meta: snapshot.meta,
    recentlySeen: snapshot.recentlySeen,
    processing: snapshot.online && snapshot.processing,
    leaseExpiresAt: snapshot.leaseExpiresAt,
    workerState: derived.state,
    workerStateHealthy: derived.healthy,
    workerStateReason: derived.reason,
    workerDiagnostics: derived.workerDiagnostics,
    lastDispatchAt: derived.lastDispatchAt,
    lastExecutionAt: derived.lastExecutionAt,
    oldestQueuedTaskAgeMs: derived.oldestQueuedTaskAgeMs,
    consecutiveDispatchFailures: derived.consecutiveDispatchFailures,
    consecutiveExecutionFailures: derived.consecutiveExecutionFailures,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    if (!verifyWorkerToken(request)) {
      return NextResponse.json({ error: "Invalid worker token." }, { status: 401 });
    }
    await updateWorkerHeartbeat(body.status === "offline" ? "offline" : "online", body.meta ?? {});
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to update worker." }, { status: 400 });
  }
}
