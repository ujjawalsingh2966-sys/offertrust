type Tone = "success" | "warning" | "danger" | "info";
type Icon = "seal" | "clock" | "cross" | "warn" | "dot" | "flag";

type Def = { label: string; tone: Tone; icon: Icon; explain: string };

/** Verification, lifecycle, membership, org and blacklist statuses. Text and icon always render together. */
const STATUS: Record<string, Def> = {
  VERIFIED: {
    label: "Verified",
    tone: "success",
    icon: "seal",
    explain: "Matches the issuer's record.",
  },
  PENDING_VERIFICATION: {
    label: "Pending verification",
    tone: "warning",
    icon: "clock",
    explain: "A reviewer has not decided yet.",
  },
  REJECTED: {
    label: "Rejected",
    tone: "danger",
    icon: "cross",
    explain: "Reviewed and not accepted as genuine.",
  },
  EXPIRED: {
    label: "Expired",
    tone: "warning",
    icon: "clock",
    explain: "The offer period has ended.",
  },
  OFFERED: {
    label: "Offered",
    tone: "info",
    icon: "dot",
    explain: "Waiting for the candidate's answer.",
  },
  ACCEPTED: {
    label: "Accepted",
    tone: "success",
    icon: "seal",
    explain: "The candidate accepted the offer.",
  },
  DECLINED: {
    label: "Declined",
    tone: "danger",
    icon: "cross",
    explain: "The candidate declined the offer.",
  },
  WITHDRAWN: {
    label: "Withdrawn",
    tone: "info",
    icon: "dot",
    explain: "The issuer withdrew the offer.",
  },
  JOINED: { label: "Joined", tone: "success", icon: "seal", explain: "The candidate has joined." },
  PENDING: { label: "Pending", tone: "warning", icon: "clock", explain: "Waiting for approval." },
  APPROVED: { label: "Approved", tone: "success", icon: "seal", explain: "Approved." },
  REVOKED: { label: "Revoked", tone: "danger", icon: "cross", explain: "Access was withdrawn." },
  SUSPENDED: {
    label: "Suspended",
    tone: "danger",
    icon: "cross",
    explain: "The account is suspended.",
  },
  ACTIVE: { label: "Active", tone: "success", icon: "dot", explain: "In effect." },
  BLACKLISTED: {
    label: "Blacklisted",
    tone: "danger",
    icon: "flag",
    explain: "Listed after a substantiated fraud report.",
  },
  UNDER_APPEAL: {
    label: "Under appeal",
    tone: "warning",
    icon: "flag",
    explain: "Still enforced while the appeal is decided.",
  },
};

const TONE: Record<Tone, string> = {
  success: "bg-success text-success-foreground",
  warning: "bg-warning text-warning-foreground",
  danger: "bg-danger text-danger-foreground",
  info: "bg-info text-info-foreground",
};

const PATH: Record<Icon, React.ReactNode> = {
  // Verified "seal": a scalloped disc with a tick, the document-stamp motif.
  seal: (
    <>
      <path
        d="M12 2l2.4 1.7 2.9-.2 1 2.7 2.5 1.5-.8 2.8L21 12l-1.9 2.2.8 2.8-2.5 1.5-1 2.7-2.9-.2L12 22l-2.4-1.7-2.9.2-1-2.7-2.5-1.5.8-2.8L3 12l1.9-2.2-.8-2.8 2.5-1.5 1-2.7 2.9.2z"
        fill="currentColor"
        opacity=".2"
      />
      <path
        d="M8 12.5l2.7 2.7L16 9.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
      <path
        d="M12 7v5l3 2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  cross: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M9 9l6 6M15 9l-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  warn: (
    <path
      d="M12 3l10 18H2zM12 10v5M12 17.5v.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  ),
  dot: <circle cx="12" cy="12" r="5" fill="currentColor" />,
  flag: (
    <path
      d="M6 21V4h11l-2 4 2 4H6"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  ),
};

export function StatusBadge({
  status,
  explain = false,
}: {
  /** An enum value such as VERIFIED or PENDING_VERIFICATION; unknown values render as plain text. */
  status: string;
  /** Also print the plain-language reason after the badge. */
  explain?: boolean;
}) {
  const def: Def = STATUS[status] ?? {
    label: status
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/^./, (c) => c.toUpperCase()),
    tone: "info",
    icon: "dot",
    explain: "",
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span
        data-badge
        className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 text-sm font-semibold ${TONE[def.tone]}`}
      >
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="16" height="16">
          {PATH[def.icon]}
        </svg>
        {def.label}
      </span>
      {explain && def.explain ? (
        <span className="text-sm text-text-muted">{def.explain}</span>
      ) : null}
    </span>
  );
}
