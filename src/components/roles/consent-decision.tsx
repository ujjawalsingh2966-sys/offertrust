"use client";
import { useState } from "react";
import { Button } from "../ui";
import { useAction } from "./forms";

/** Approve (with the candidate's own choice of fields and offers) or deny one pending request. */
export function ConsentDecision(p: {
  requestId: string;
  orgName: string;
  fields: { value: string; label: string }[];
  offers: { id: string; label: string }[];
}) {
  const { busy, run, live } = useAction();
  const [err, setErr] = useState("");
  const base = `/api/consent/requests/${p.requestId}/decide`;
  const approve = async (form: HTMLFormElement) => {
    const f = new FormData(form);
    const fields = f.getAll("fields").map(String);
    const offerIds = f.getAll("offerIds").map(String);
    if (!fields.length || !offerIds.length) {
      setErr("Choose at least one field and one offer to share, or deny the request.");
      return;
    }
    setErr("");
    await run(base, {
      body: { decision: "APPROVE", fields, offerIds },
      success: "Access granted.",
    });
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void approve(e.currentTarget);
      }}
      className="space-y-3"
    >
      <fieldset>
        <legend className="font-semibold">Fields to share</legend>
        {p.fields.map((x) => (
          <label key={x.value} className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              name="fields"
              value={x.value}
              defaultChecked
              className="size-5"
            />
            {x.label}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend className="font-semibold">Offers to share (verified only)</legend>
        {p.offers.length === 0 ? (
          <p className="text-text-muted">You have no verified offers to share. You can deny.</p>
        ) : (
          p.offers.map((o) => (
            <label key={o.id} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" name="offerIds" value={o.id} className="size-5" />
              {o.label}
            </label>
          ))
        )}
      </fieldset>
      {err ? (
        <p role="alert" className="font-semibold text-danger-foreground">
          {"\u2716"} {err}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy || p.offers.length === 0}>
          Approve<span className="sr-only"> request from {p.orgName}</span>
        </Button>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void run(base, { body: { decision: "DENY" }, success: "Request denied." })}
        >
          Deny<span className="sr-only"> request from {p.orgName}</span>
        </Button>
      </div>
      {live}
    </form>
  );
}
