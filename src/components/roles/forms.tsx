"use client";
// Small client islands for role screens: every mutation is a same-origin JSON/multipart fetch to an existing API route.
import { useRouter } from "next/navigation";
import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { Button, type ButtonVariant } from "../ui/button";
import { Field } from "../ui/field";

export function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const run = useCallback(
    async (
      url: string,
      o: { body?: unknown; form?: FormData; success: string; refresh?: boolean; method?: string },
    ): Promise<Record<string, unknown> | null> => {
      setBusy(true);
      setStatus(null);
      setFieldErrors({});
      try {
        const res = await fetch(url, {
          method: o.method ?? "POST",
          credentials: "same-origin",
          headers: o.form ? undefined : { "Content-Type": "application/json" },
          body: o.form ?? (o.body === undefined ? undefined : JSON.stringify(o.body)),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          const e = data?.error;
          setFieldErrors(e?.details?.fields ?? {});
          setStatus({ ok: false, text: e?.message ?? `Request failed (${res.status})` });
          return null;
        }
        setStatus({ ok: true, text: o.success });
        if (o.refresh !== false) router.refresh();
        return data ?? {};
      } catch {
        setStatus({ ok: false, text: "Network error. Check your connection and try again." });
        return null;
      } finally {
        setBusy(false);
      }
    },
    [router],
  );
  const live = (
    <div
      role="status"
      aria-live="polite"
      className={`mt-2 min-h-6 text-sm font-semibold ${status?.ok === false ? "text-danger-foreground" : "text-success-foreground"}`}
    >
      {status ? `${status.ok ? "\u2714" : "\u2716"} ${status.text}` : ""}
    </div>
  );
  return { busy, run, fieldErrors, live };
}

/** One-click mutation (accept, approve, revoke, mark read...). */
export function ActionButton(p: {
  action: string;
  label: string;
  /** Visually hidden suffix that makes the name unique among per-row buttons, e.g. "for offer OT-123". */
  target?: string;
  success: string;
  body?: unknown;
  variant?: ButtonVariant;
  confirm?: string;
  describedBy?: string;
}) {
  const { busy, run, live } = useAction();
  return (
    <span className="inline-block">
      <Button
        variant={p.variant ?? "secondary"}
        disabled={busy}
        aria-describedby={p.describedBy}
        onClick={() => {
          if (p.confirm && !window.confirm(p.confirm)) return;
          void run(p.action, { body: p.body, success: p.success });
        }}
      >
        {busy ? "Working..." : p.label}
        {p.target ? <span className="sr-only"> {p.target}</span> : null}
      </Button>
      {live}
    </span>
  );
}

export type FieldDef = {
  name: string;
  label: string;
  kind?: "text" | "email" | "number" | "date" | "password" | "textarea" | "select" | "file";
  required?: boolean;
  hint?: string;
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  accept?: string;
  defaultValue?: string;
};
export type CheckDef = {
  name: string;
  legend: string;
  options: { value: string; label: string }[];
  required?: boolean;
  defaultAll?: boolean;
};

/** Declarative form: builds the body from FormData, shows server field errors next to the fields. */
export function ApiForm(p: {
  action: string;
  fields: FieldDef[];
  checks?: CheckDef[];
  submit: string;
  /** Visually hidden suffix that makes the submit button name unique among repeated forms. */
  target?: string;
  success: string;
  extra?: Record<string, unknown>;
  multipart?: boolean;
  /** Live check that ctcFixed + ctcVariable <= ctcTotal. */
  sumCheck?: boolean;
  danger?: boolean;
  keepOnSuccess?: boolean;
  /** Makes DOM ids unique when several forms share a page (body keys stay unchanged). */
  idSuffix?: string;
  onSuccess?: (data: Record<string, unknown>) => void;
  children?: ReactNode;
}) {
  const { busy, run, fieldErrors, live } = useAction();
  const sfx = p.idSuffix ?? "";
  const [sumErr, setSumErr] = useState("");
  const num = (f: FormData, k: string) => Number(f.get(k) || 0);
  const checkSum = (form: HTMLFormElement) => {
    if (!p.sumCheck) return;
    const f = new FormData(form);
    const bad = num(f, "ctcFixed") + num(f, "ctcVariable") > num(f, "ctcTotal");
    setSumErr(bad ? "Fixed plus Variable must not exceed total CTC" : "");
  };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (p.sumCheck && sumErr) return;
    let init: { form?: FormData; body?: unknown };
    if (p.multipart) {
      for (const [k, v] of [...f.entries()]) if (v instanceof File && v.size === 0) f.delete(k);
      for (const [k, v] of Object.entries(p.extra ?? {})) f.set(k, String(v));
      init = { form: f };
    } else {
      const body: Record<string, unknown> = { ...p.extra };
      for (const d of p.fields) {
        const v = String(f.get(d.name + sfx) ?? "");
        if (v === "" && !d.required) continue;
        body[d.name] = d.kind === "number" ? Number(v) : v;
      }
      for (const c of p.checks ?? []) body[c.name] = f.getAll(c.name + sfx);
      init = { body };
    }
    const data = await run(p.action, { ...init, success: p.success });
    if (data) {
      if (!p.keepOnSuccess) form.reset();
      p.onSuccess?.(data);
    }
  }
  return (
    <form onSubmit={submit} onChange={(e) => checkSum(e.currentTarget)} noValidate={false}>
      {p.fields.map((d) => {
        const kind = d.kind ?? "text";
        const error = fieldErrors[d.name] ?? (d.name === "ctcTotal" && sumErr ? sumErr : undefined);
        const shared = {
          label: d.label,
          name: d.name + sfx,
          hint: d.hint,
          error,
          required: d.required,
        };
        if (kind === "textarea")
          return (
            <Field
              key={d.name}
              as="textarea"
              {...shared}
              minLength={d.minLength}
              maxLength={d.maxLength}
              defaultValue={d.defaultValue}
            />
          );
        if (kind === "select")
          return (
            <Field key={d.name} as="select" {...shared} defaultValue={d.defaultValue}>
              {d.options?.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Field>
          );
        return (
          <Field
            key={d.name}
            type={kind}
            {...shared}
            min={d.min}
            max={d.max}
            minLength={d.minLength}
            maxLength={d.maxLength}
            accept={d.accept}
            defaultValue={d.defaultValue}
            {...(kind === "number" ? { inputMode: "numeric" as const, step: 1 } : {})}
          />
        );
      })}
      {p.checks?.map((c) => (
        <fieldset key={c.name} className="mb-4">
          <legend className="mb-1 font-semibold">
            {c.legend}
            {c.required ? <span className="font-normal text-text-muted"> (required)</span> : null}
          </legend>
          {c.options.map((o) => (
            <label key={o.value} className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                name={c.name + sfx}
                value={o.value}
                defaultChecked={c.defaultAll}
                className="size-5"
              />
              {o.label}
            </label>
          ))}
        </fieldset>
      ))}
      {p.children}
      <Button type="submit" variant={p.danger ? "danger" : "primary"} disabled={busy}>
        {busy ? "Working..." : p.submit}
        {p.target ? <span className="sr-only"> {p.target}</span> : null}
      </Button>
      {live}
    </form>
  );
}
