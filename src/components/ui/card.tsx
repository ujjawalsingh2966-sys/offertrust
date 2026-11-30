import type { ComponentProps, ReactNode } from "react";

export function Card({ className = "", ...rest }: ComponentProps<"section">) {
  return (
    <section
      className={`rounded-lg border border-border bg-surface p-5 text-text ${className}`}
      {...rest}
    />
  );
}

/** The page's single h1, with an optional lead and one primary action. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="max-w-prose">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {description ? <p className="mt-2 text-text-muted">{description}</p> : null}
      </div>
      {actions ? <div>{actions}</div> : null}
    </div>
  );
}

const ALERT = {
  info: ["bg-info text-info-foreground", "ℹ", "Note"],
  success: ["bg-success text-success-foreground", "✔", "Success"],
  warning: ["bg-warning text-warning-foreground", "⚠", "Warning"],
  danger: ["bg-danger text-danger-foreground", "✖", "Error"],
} as const;

/** danger and warning are announced assertively (role="alert"); the others politely (role="status"). */
export function Alert({
  tone = "info",
  title,
  children,
  ...rest
}: {
  tone?: keyof typeof ALERT;
  title?: string;
  children?: ReactNode;
} & Omit<ComponentProps<"div">, "title" | "children">) {
  const [cls, icon, word] = ALERT[tone];
  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={`mb-4 rounded-md border border-current p-4 ${cls}`}
      {...rest}
    >
      <p className="font-semibold">
        <span aria-hidden="true">{icon} </span>
        <span className="sr-only">{word}: </span>
        {title}
      </p>
      {children ? <div className={title ? "mt-1" : ""}>{children}</div> : null}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-dashed border-border-strong p-8 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {children ? <div className="mx-auto mt-1 max-w-prose text-text-muted">{children}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** Persistent polite live region. Render it empty on first paint and change its text to announce. */
export function LiveRegion({
  children,
  className = "",
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className={className}>
      {children}
    </div>
  );
}
