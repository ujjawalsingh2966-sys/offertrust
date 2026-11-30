import type { ComponentProps, ReactNode } from "react";

type Common = { label: string; name: string; hint?: string; error?: string };
type Own = "name" | "id" | "ref" | "aria-invalid" | "aria-describedby";
export type FieldProps = Common &
  (
    | ({ as?: "input" } & Omit<ComponentProps<"input">, Own>)
    | ({ as: "select"; children: ReactNode } & Omit<ComponentProps<"select">, Own>)
    | ({ as: "textarea" } & Omit<ComponentProps<"textarea">, Own>)
  );

export const controlClass =
  "min-h-11 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-text";

/** Label, control, hint and error wired together: the control's id is its `name`. */
export function Field(props: FieldProps) {
  const { label, name, hint, error, as = "input", ...rest } = props;
  const hintId = hint ? `${name}-hint` : undefined;
  const errorId = error ? `${name}-error` : undefined;
  const common = {
    id: name,
    name,
    className: controlClass,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": [hintId, errorId].filter(Boolean).join(" ") || undefined,
  };
  return (
    <div className="mb-4">
      <label htmlFor={name} className="mb-1 block font-semibold">
        {label}
        {rest.required ? <span className="font-normal text-text-muted"> (required)</span> : null}
      </label>
      {hint ? (
        <p id={hintId} className="mb-1 text-sm text-text-muted">
          {hint}
        </p>
      ) : null}
      {as === "select" ? (
        <select {...common} {...(rest as ComponentProps<"select">)} />
      ) : as === "textarea" ? (
        <textarea rows={4} {...common} {...(rest as ComponentProps<"textarea">)} />
      ) : (
        <input {...common} {...(rest as ComponentProps<"input">)} />
      )}
      {error ? (
        <p id={errorId} className="mt-1 text-sm font-semibold text-danger-foreground">
          <span aria-hidden="true">✖ </span>
          {error}
        </p>
      ) : null}
    </div>
  );
}
