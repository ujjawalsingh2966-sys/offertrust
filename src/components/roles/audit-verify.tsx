"use client";
import { useState } from "react";
import { Button } from "../ui";
import { useAction } from "./forms";

export function AuditVerify() {
  const { busy, run, live } = useAction();
  const [result, setResult] = useState("");
  return (
    <div>
      <Button
        disabled={busy}
        onClick={async () => {
          setResult("");
          const d = await run("/api/admin/audit/verify", {
            success: "Verification finished.",
            refresh: false,
          });
          if (d) {
            const parts = [
              d.count !== undefined ? `${String(d.count)} events` : "",
              d.headHash ? `head ${String(d.headHash).slice(0, 12)}` : "",
            ].filter(Boolean);
            setResult(
              d.ok
                ? `\u2714 Audit chain is intact${parts.length ? ` (${parts.join(", ")})` : ""}.`
                : `\u2716 Audit chain is broken at entry ${String(d.brokenSeq ?? "unknown")}.`,
            );
          }
        }}
      >
        {busy ? "Verifying..." : "Verify audit chain"}
      </Button>
      <div role="status" aria-live="polite" className="mt-2 font-semibold">
        {result}
      </div>
      {live}
    </div>
  );
}
