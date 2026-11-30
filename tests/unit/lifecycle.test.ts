import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  nextLifecycleStatus,
  type LifecycleActor,
  type LifecycleStatus,
} from "../../src/server/domain/lifecycle";

const STATUSES: LifecycleStatus[] = ["OFFERED", "ACCEPTED", "DECLINED", "WITHDRAWN", "JOINED"];
const ACTORS: LifecycleActor[] = ["CANDIDATE", "HR"];

// Requirement 12.1, written independently of the implementation.
const PERMITTED = new Set([
  "CANDIDATE OFFERED ACCEPTED",
  "CANDIDATE OFFERED DECLINED",
  "CANDIDATE ACCEPTED WITHDRAWN",
  "HR OFFERED WITHDRAWN",
  "HR ACCEPTED WITHDRAWN",
  "HR ACCEPTED JOINED",
]);

describe("nextLifecycleStatus", () => {
  it.each([...PERMITTED])("permits %s", (row) => {
    const [actor, from, to] = row.split(" ") as [LifecycleActor, LifecycleStatus, LifecycleStatus];
    expect(nextLifecycleStatus(from, actor, to)).toBe(to);
  });

  it("returns null for every transition outside the table", () => {
    for (const actor of ACTORS)
      for (const from of STATUSES)
        for (const to of STATUSES)
          if (!PERMITTED.has(`${actor} ${from} ${to}`)) {
            expect(nextLifecycleStatus(from, actor, to), `${actor} ${from}->${to}`).toBeNull();
          }
  });

  it("samples: candidate cannot mark JOINED, HR cannot accept or decline, terminal states are final", () => {
    expect(nextLifecycleStatus("ACCEPTED", "CANDIDATE", "JOINED")).toBeNull();
    expect(nextLifecycleStatus("OFFERED", "HR", "ACCEPTED")).toBeNull();
    expect(nextLifecycleStatus("OFFERED", "HR", "DECLINED")).toBeNull();
    for (const actor of ACTORS)
      for (const to of STATUSES) {
        expect(nextLifecycleStatus("DECLINED", actor, to)).toBeNull();
        expect(nextLifecycleStatus("WITHDRAWN", actor, to)).toBeNull();
        expect(nextLifecycleStatus("JOINED", actor, to)).toBeNull();
      }
  });

  it("returns null for a same-status request", () => {
    expect(nextLifecycleStatus("OFFERED", "CANDIDATE", "OFFERED")).toBeNull();
  });
});

it("property: arbitrary action sequences follow only the permitted lifecycle transitions", () => {
  const action = fc.record({ actor: fc.constantFrom(...ACTORS), to: fc.constantFrom(...STATUSES) });
  fc.assert(
    fc.property(fc.array(action, { maxLength: 100 }), (actions) => {
      let actual: LifecycleStatus = "OFFERED";
      let expected: LifecycleStatus = "OFFERED";
      for (const { actor, to } of actions) {
        const next = nextLifecycleStatus(actual, actor, to);
        if (next) actual = next;
        if (PERMITTED.has(`${actor} ${expected} ${to}`)) expected = to;
        expect(actual).toBe(expected);
      }
    }),
    { numRuns: 200 },
  );
});
