import { describe, expect, it } from "vitest";
import { detectEmlDomainMismatch, parseEmlHeaders } from "../../src/server/domain/eml-parser";

describe("eml-parser", () => {
  it("parses folded headers and detects Reply-To / Return-Path domain mismatches", () => {
    const spoofed = [
      "From: HR Team <hr@acme.com>",
      "Reply-To: recruiter@gmail.com",
      "Return-Path: <bounce@acme.com>",
      "Received: from mail.acme.com",
      " by mx.example.com",
      "",
      "Body text",
    ].join("\r\n");

    const headers = parseEmlHeaders(spoofed);
    expect(headers.from).toContain("hr@acme.com");
    expect(headers.received).toHaveLength(1);
    expect(headers.received[0]).toContain("by mx.example.com");
    expect(detectEmlDomainMismatch(spoofed)).toBe(true);
  });

  it("returns false when all routing domains match From", () => {
    const clean = [
      "From: HR Team <hr@acme.com>",
      "Reply-To: careers@acme.com",
      "Return-Path: <bounce@acme.com>",
      "",
      "Body text",
    ].join("\n");
    expect(detectEmlDomainMismatch(clean)).toBe(false);
  });
});
