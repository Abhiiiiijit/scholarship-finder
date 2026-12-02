import { describe, expect, it, vi } from "vitest";
import { fetchPage, networkReason } from "./page-fetch";

const TEXT = "Candidate should be Domicile of Maharashtra State. ".repeat(10);
const html = (status = 200) => new Response(`<p>${TEXT}</p>`, { status, headers: { "content-type": "text/html" } });
const netError = (code: string) => Object.assign(new TypeError("fetch failed"), { cause: { code } });

describe("fetchPage", () => {
  it("retries once after a 503 and reads the page", async () => {
    const f = vi.fn().mockResolvedValueOnce(html(503)).mockResolvedValueOnce(html());
    expect((await fetchPage("https://x.gov.in", f, 1000, 0)).status).toBe("ok");
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("retries once after a network error, then names the cause", async () => {
    const f = vi.fn().mockRejectedValue(netError("UNABLE_TO_VERIFY_LEAF_SIGNATURE"));
    expect(await fetchPage("https://x.gov.in", f, 1000, 0)).toEqual({
      status: "error",
      reason: "could not be reached (security certificate problem)",
    });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("does not retry a site that refuses automated reads", async () => {
    const f = vi.fn().mockResolvedValue(html(403));
    expect(await fetchPage("https://x.gov.in", f, 1000, 0)).toMatchObject({ status: "blocked" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("reports a 503 that lasts", async () => {
    const f = vi.fn().mockImplementation(async () => html(503));
    expect(await fetchPage("https://x.gov.in", f, 1000, 0)).toEqual({ status: "error", reason: "answered 503" });
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe("networkReason", () => {
  it("names DNS, refused and dropped connections", () => {
    expect(networkReason(netError("ENOTFOUND"))).toBe("could not be reached (site name not found)");
    expect(networkReason(netError("ECONNREFUSED"))).toBe("could not be reached (connection refused)");
    expect(networkReason(netError("ECONNRESET"))).toBe("could not be reached (connection dropped)");
    expect(networkReason(new Error("boom"))).toBe("could not be reached");
  });
});
