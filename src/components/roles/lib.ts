import {
  nextLifecycleStatus,
  type LifecycleActor,
  type LifecycleStatus,
} from "../../server/domain/lifecycle";
import { AppError } from "../../server/http/errors";

export const PAGE_SIZE = 20;

export const inr = (n: number | null | undefined) =>
  n == null
    ? "\u2014"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
      }).format(n);

export const fmtDate = (d: Date | string | null | undefined) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "\u2014";

export const fmtDateTime = (d: Date | string | null | undefined) =>
  d
    ? new Date(d).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      })
    : "\u2014";

export const LIFECYCLE: LifecycleStatus[] = [
  "OFFERED",
  "ACCEPTED",
  "DECLINED",
  "WITHDRAWN",
  "JOINED",
];

/** Buttons a side may show: mirrors the server rule (12.1, 12.4) so a denied action never renders. */
export function allowedTransitions(
  current: LifecycleStatus,
  verification: string,
  side: LifecycleActor,
): LifecycleStatus[] {
  if (verification === "REJECTED" || verification === "EXPIRED") return [];
  return LIFECYCLE.filter((s) => nextLifecycleStatus(current, side, s));
}

export const TRANSITION_LABEL: Partial<Record<LifecycleStatus, string>> = {
  ACCEPTED: "Accept offer",
  DECLINED: "Decline offer",
  WITHDRAWN: "Withdraw",
  JOINED: "Mark as joined",
};

export type Loaded<T> = { data: T; error?: undefined } | { data?: undefined; error: string };

/** Runs a service read; a refusal (e.g. membership still pending) becomes a message, not a crash. */
export async function load<T>(fn: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { data: await fn() };
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    console.error("page load failed", e instanceof Error ? e.name : typeof e);
    return { error: "Something went wrong loading this page. Try again shortly." };
  }
}
