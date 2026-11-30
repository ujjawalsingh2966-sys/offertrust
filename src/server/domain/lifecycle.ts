export type LifecycleStatus = "OFFERED" | "ACCEPTED" | "DECLINED" | "WITHDRAWN" | "JOINED";
export type LifecycleActor = "CANDIDATE" | "HR";

// Requirement 12.1. Statuses absent from a row (DECLINED, WITHDRAWN, JOINED) allow nothing.
const PERMITTED: Record<LifecycleActor, Partial<Record<LifecycleStatus, LifecycleStatus[]>>> = {
  CANDIDATE: { OFFERED: ["ACCEPTED", "DECLINED"], ACCEPTED: ["WITHDRAWN"] },
  HR: { OFFERED: ["WITHDRAWN"], ACCEPTED: ["WITHDRAWN", "JOINED"] },
};

// null = not permitted (caller maps to CONFLICT). Verification_Status REJECTED/EXPIRED (12.4)
// is checked by the caller, which owns that field.
export function nextLifecycleStatus(
  current: LifecycleStatus,
  actor: LifecycleActor,
  requested: LifecycleStatus,
): LifecycleStatus | null {
  return PERMITTED[actor][current]?.includes(requested) ? requested : null;
}
