import { DocumentAnalysisView } from "./document-analysis";
import type { ReactNode } from "react";
import type { RiskSignalRecord } from "../../server/db/schema/offers";
import type { LifecycleStatus } from "../../server/domain/lifecycle";
import type { getOffer } from "../../server/services/offers";
import { Card, LinkButton, StatusBadge } from "../ui";
import { ActionButton } from "./forms";
import { TRANSITION_LABEL, allowedTransitions, fmtDate, fmtDateTime, inr } from "./lib";

type Offer = Awaited<ReturnType<typeof getOffer>>;

const SEVERITY: Record<string, string> = {
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
};

/** Plain-language evidence, never a bare verdict (UX principle 3). */
export function RiskSignals({ signals }: { signals: RiskSignalRecord[] | null | undefined }) {
  if (!signals?.length)
    return <p className="text-text-muted">No risk signals were found on this letter.</p>;
  return (
    <ul className="space-y-2">
      {signals.map((s, i) => (
        <li key={`${s.code}-${i}`} className="rounded-md border border-border p-3">
          <p className="font-semibold">
            <span aria-hidden="true">{"\u26A0"} </span>
            {SEVERITY[s.severity] ?? s.severity} concern: {s.code.replace(/_/g, " ").toLowerCase()}
          </p>
          <p className="text-text-muted">{s.explanation}</p>
        </li>
      ))}
    </ul>
  );
}

export function Timeline({ history }: { history: Offer["history"] }) {
  return (
    <ol className="space-y-1 text-sm" aria-label="Status history">
      {history.map((h, i) => (
        <li key={i} className="flex flex-wrap items-center gap-2">
          <StatusBadge status={h.newStatus} />
          <span className="text-text-muted">{fmtDateTime(h.createdAt)}</span>
          {h.note ? <span>{h.note}</span> : null}
        </li>
      ))}
    </ol>
  );
}

export function Money({ o }: { o: Pick<Offer, "ctcTotal" | "ctcFixed" | "ctcVariable"> }) {
  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div>
        <dt className="text-sm text-text-muted">Total CTC</dt>
        <dd className="text-xl font-bold [overflow-wrap:anywhere]">{inr(o.ctcTotal)}</dd>
      </div>
      <div>
        <dt className="text-sm text-text-muted">Fixed</dt>
        <dd className="[overflow-wrap:anywhere]">{inr(o.ctcFixed)}</dd>
      </div>
      <div>
        <dt className="text-sm text-text-muted">Variable</dt>
        <dd className="[overflow-wrap:anywhere]">{inr(o.ctcVariable)}</dd>
      </div>
    </dl>
  );
}

export function TransitionButtons({
  o,
  side,
}: {
  o: Pick<Offer, "id" | "lifecycleStatus" | "verificationStatus"> & { publicCode?: string };
  side: "CANDIDATE" | "HR";
}) {
  const next = allowedTransitions(o.lifecycleStatus, o.verificationStatus, side);
  if (!next.length) return null;
  return (
    <div className="flex flex-wrap gap-3">
      {next.map((s: LifecycleStatus) => (
        <ActionButton
          key={s}
          action={`/api/offers/${o.id}/status`}
          body={{ status: s }}
          label={TRANSITION_LABEL[s] ?? s}
          target={o.publicCode ? `for offer ${o.publicCode}` : undefined}
          variant={s === "ACCEPTED" || s === "JOINED" ? "primary" : "secondary"}
          success={`Offer marked ${s.toLowerCase()}.`}
          confirm={
            s === "ACCEPTED" || s === "DECLINED" || s === "WITHDRAWN"
              ? `${TRANSITION_LABEL[s]}? This cannot be undone.`
              : undefined
          }
        />
      ))}
    </div>
  );
}

/** Hero card of the candidate "My offers" screen. */
export function OfferCard({ o }: { o: Offer }) {
  const titleId = `offer-${o.id}`;
  return (
    <Card aria-labelledby={titleId} className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id={titleId} className="text-xl font-bold">
            {o.roleTitle ?? "Role not extracted"}
          </h2>
          <p className="text-text-muted">{o.company ?? "Issuer not yet matched"}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <StatusBadge status={o.verificationStatus} />
          <StatusBadge status={o.lifecycleStatus} />
        </div>
      </div>
      <Money o={o} />
      <p className="text-sm text-text-muted">Valid until {fmtDate(o.validUntil)}</p>
      <Timeline history={o.history} />
      <div className="flex flex-wrap items-center gap-3">
        <LinkButton variant="secondary" href={`/candidate/offers/${o.id}`}>
          Open offer<span className="sr-only"> {o.roleTitle}</span>
        </LinkButton>
        {o.documentId ? (
          <a href={`/api/documents/${o.documentId}`}>
            Download letter<span className="sr-only"> for {o.roleTitle}</span>
          </a>
        ) : null}
      </div>
      <TransitionButtons o={o} side="CANDIDATE" />
    </Card>
  );
}

export function OfferDetail({
  o,
  side,
  extra,
}: {
  o: Offer;
  side: "CANDIDATE" | "HR" | null;
  extra?: ReactNode;
}) {
  return (
    <div className="space-y-5">
      <Card className="space-y-3">
        <h2 className="text-xl font-bold">
          {o.roleTitle ?? "Role not extracted"} at {o.company ?? "unmatched issuer"}
        </h2>
        <div className="flex flex-wrap gap-3">
          <StatusBadge status={o.verificationStatus} explain />
          <StatusBadge status={o.lifecycleStatus} />
        </div>
        <Money o={o} />
        <dl className="grid gap-2 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-text-muted">Offer code</dt>
            <dd className="font-mono">{o.publicCode}</dd>
          </div>
          <div>
            <dt className="text-sm text-text-muted">Joining date</dt>
            <dd>{fmtDate(o.joiningDate)}</dd>
          </div>
          <div>
            <dt className="text-sm text-text-muted">Valid until</dt>
            <dd>{fmtDate(o.validUntil)}</dd>
          </div>
          <div>
            <dt className="text-sm text-text-muted">Location</dt>
            <dd>{o.workLocation ?? "\u2014"}</dd>
          </div>
        </dl>
        {o.documentId ? <a href={`/api/documents/${o.documentId}`}>Download letter (PDF)</a> : null}
        {side ? <TransitionButtons o={o} side={side} /> : null}
      </Card>
      <DocumentAnalysisView report={o.analysisReport} />
      {o.source === "ISSUED" && o.signingKeyId ? (
        <Card>
          <h2 className="text-lg font-bold">Signing key status</h2>
          <p>
            {o.signingKeyStatus ?? "Unavailable"}.{" "}
            {o.signingKeyStatus === "REVOKED"
              ? "Do not rely on this signature; the registry status above is historical."
              : "Check the public verification page for current file and signature trust."}
          </p>
        </Card>
      ) : null}
      {o.rejectionReason ? (
        <Card>
          <h2 className="text-lg font-bold">Why this was rejected</h2>
          <p>{o.rejectionReason}</p>
        </Card>
      ) : null}
      {o.source === "UPLOADED" ? (
        <Card className="space-y-2">
          <h2 className="text-lg font-bold">Why this was flagged</h2>
          {o.extractionMethod === "AI" ? (
            <p className="text-sm text-text-muted">
              <span aria-hidden="true">{"\u2139"} </span>
              Details were read from the letter by an AI model. This is advisory: the issuer or a
              reviewer makes the final decision.
            </p>
          ) : null}
          <RiskSignals signals={o.riskSignals} />
        </Card>
      ) : null}
      <Card>
        <h2 className="mb-2 text-lg font-bold">History</h2>
        <Timeline history={o.history} />
      </Card>
      {extra}
    </div>
  );
}
