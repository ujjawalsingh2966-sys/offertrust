import { describe, expect, it } from "vitest";
import { allowedTransitions, fmtDate, inr } from "../../src/components/roles/lib";

describe("allowedTransitions", () => {
  it("shows Accept and Decline to a candidate on an open offer", () => {
    expect(allowedTransitions("OFFERED", "VERIFIED", "CANDIDATE")).toEqual([
      "ACCEPTED",
      "DECLINED",
    ]);
  });
  it("lets HR withdraw or mark an accepted offer joined", () => {
    expect(allowedTransitions("ACCEPTED", "VERIFIED", "HR")).toEqual(["WITHDRAWN", "JOINED"]);
  });
  it("shows nothing for terminal statuses or rejected/expired offers", () => {
    expect(allowedTransitions("JOINED", "VERIFIED", "HR")).toEqual([]);
    expect(allowedTransitions("OFFERED", "REJECTED", "CANDIDATE")).toEqual([]);
    expect(allowedTransitions("OFFERED", "EXPIRED", "HR")).toEqual([]);
  });
});

describe("formatters", () => {
  it("formats rupees and dashes for missing values", () => {
    expect(inr(1200000)).toContain("12,00,000");
    expect(inr(null)).toBe("\u2014");
    expect(fmtDate(null)).toBe("\u2014");
  });
});
