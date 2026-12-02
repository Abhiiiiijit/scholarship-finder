import { describe, expect, it } from "vitest";
import { daysUntilHidden, sourceAdvice } from "./source-advice";

describe("sourceAdvice", () => {
  it("gives each kind of failure its own next step", () => {
    expect(sourceAdvice({ status: "blocked", error: "refuses automated reads (403)" })).toMatch(/Mark verified and publish/);
    expect(sourceAdvice({ status: "error", error: "answered 503" })).toMatch(/tries again every morning/);
    expect(sourceAdvice({ status: "error", error: "answered 404" })).toMatch(/moved/);
    expect(sourceAdvice({ status: "error", error: "no readable text (scanned or script-rendered)" })).toMatch(/PDF/);
    expect(sourceAdvice({ status: "error", error: "could not be reached" })).toMatch(/Open the page in your browser/);
  });
});

describe("daysUntilHidden", () => {
  const now = new Date("2026-12-02T00:00:00Z");
  it("counts down from 90 days after the last verification", () => {
    expect(daysUntilHidden(new Date("2026-11-22T00:00:00Z"), now)).toBe(80);
    expect(daysUntilHidden(new Date("2026-01-01T00:00:00Z"), now)).toBe(0);
    expect(daysUntilHidden(null, now)).toBeNull();
  });
});
