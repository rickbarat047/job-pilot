import { affectedRows, newId, nowIso, run, transaction } from "./db";

/**
 * Atomic application state transitions for the submission path.
 *
 * Exactly-once submission rests on one rule: the Approved -> Applying claim
 * is a conditional UPDATE that must succeed (exactly one row changed)
 * BEFORE any external side effect (email send, browser-task enqueue).
 * A concurrent or duplicate submit loses the claim and must not repeat the
 * side effect. Every later transition out of Applying is likewise
 * conditional on still being in Applying, so a racing transition (withdraw,
 * worker result, retry) is never silently overwritten.
 */

export type SubmissionMethod = "email" | "browser";

/**
 * Claim an Approved application for submission. Returns true only for the
 * single caller that won the Approved -> Applying transition; the claim and
 * its audit event commit together.
 */
export async function claimApprovedApplication(
  userId: string,
  applicationId: string,
  method: SubmissionMethod,
): Promise<boolean> {
  const now = nowIso();
  return transaction(async (db) => {
    const result = await db.run(
      "UPDATE applications SET state='Applying', application_method=?, last_event_at=?, updated_at=? WHERE id=? AND user_id=? AND state='Approved'",
      [method, now, now, applicationId, userId],
    );
    if (affectedRows(result) !== 1) return false;
    await db.run(
      "INSERT INTO application_events (id, application_id, user_id, event_type, from_state, to_state, detail, created_at) VALUES (?, ?, ?, 'application.submission_claimed', 'Approved', 'Applying', ?, ?)",
      [newId("evt"), applicationId, userId, JSON.stringify({ method }), now],
    );
    return true;
  });
}

export type ClaimedTransitionTarget = "Applied" | "Application Failed" | "Approved";

/**
 * Move a claimed (Applying) application to its truthful next state:
 *  - "Applied" only after a confirmed real submission,
 *  - "Application Failed" after a real attempt failed (retryable via the
 *    existing retry route),
 *  - "Approved" when no real attempt happened (demo-mode simulation or a
 *    blocked/missing configuration), so the user can simply submit again
 *    once the blocker is removed.
 * Returns false if the application was no longer in Applying.
 */
export async function transitionClaimedApplication(
  userId: string,
  applicationId: string,
  toState: ClaimedTransitionTarget,
  eventType: string,
  detail: Record<string, unknown> = {},
): Promise<boolean> {
  const now = nowIso();
  return transaction(async (db) => {
    const result = toState === "Applied"
      ? await db.run(
          "UPDATE applications SET state='Applied', applied_at=?, last_event_at=?, updated_at=? WHERE id=? AND user_id=? AND state='Applying'",
          [now, now, now, applicationId, userId],
        )
      : await db.run(
          "UPDATE applications SET state=?, last_event_at=?, updated_at=? WHERE id=? AND user_id=? AND state='Applying'",
          [toState, now, now, applicationId, userId],
        );
    if (affectedRows(result) !== 1) return false;
    await db.run(
      "INSERT INTO application_events (id, application_id, user_id, event_type, from_state, to_state, detail, created_at) VALUES (?, ?, ?, ?, 'Applying', ?, ?, ?)",
      [newId("evt"), applicationId, userId, eventType, toState, JSON.stringify(detail), now],
    );
    return true;
  });
}

/**
 * Record an event against a claimed application without changing its state
 * (e.g. the browser task id once enqueueing succeeded).
 */
export async function recordClaimedApplicationEvent(
  userId: string,
  applicationId: string,
  eventType: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  const now = nowIso();
  await run(
    "INSERT INTO application_events (id, application_id, user_id, event_type, from_state, to_state, detail, created_at) VALUES (?, ?, ?, ?, 'Applying', 'Applying', ?, ?)",
    [newId("evt"), applicationId, userId, eventType, JSON.stringify(detail), now],
  );
}

/**
 * Atomically approve an application from an expected current state.
 * Returns false if the state changed concurrently, so a racing approve /
 * withdraw / submit can never be overwritten or double-evented.
 */
export async function approveApplication(
  userId: string,
  applicationId: string,
  fromState: string,
): Promise<boolean> {
  const now = nowIso();
  return transaction(async (db) => {
    const result = await db.run(
      "UPDATE applications SET state='Approved', approval_required=0, approved_at=?, last_event_at=?, updated_at=? WHERE id=? AND user_id=? AND state=?",
      [now, now, now, applicationId, userId, fromState],
    );
    if (affectedRows(result) !== 1) return false;
    await db.run(
      "INSERT INTO application_events (id, application_id, user_id, event_type, from_state, to_state, detail, created_at) VALUES (?, ?, ?, 'application.approved', ?, 'Approved', '{}', ?)",
      [newId("evt"), applicationId, userId, fromState, now],
    );
    return true;
  });
}
