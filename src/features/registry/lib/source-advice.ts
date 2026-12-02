import { FRESH_DAYS } from "@/domain/rules/snapshot";

// A04: what the admin should do about a source page the daily check could not read.
// Blocked or failing pages never change a scheme, so until one is read again it is not re-verified
// and drops out of the snapshot FRESH_DAYS after its last verification.

export type SourceProblem = { status: string | null; error: string | null };

export function sourceAdvice({ status, error }: SourceProblem): string {
  const e = error ?? "";
  if (status === "blocked")
    return "This site turns away automated readers. Open the page, check the quotes still match, then press “Mark verified and publish” in the editor.";
  if (/no readable text/.test(e))
    return "This page builds its text in the browser, so its words can’t be compared. Point the rule at the scheme’s PDF or a plain page with the same words, or verify it by hand.";
  if (/answered (404|410)|site name not found/.test(e))
    return "The page seems to have moved. Find the new official page and update the link in the editor.";
  if (/answered 5\d\d|timed out|connection dropped/.test(e))
    return "The site was down or slow during the check. Paatra tries again every morning, so wait unless this lasts a week.";
  return "The checker couldn’t connect. Open the page in your browser: if it loads, check the quotes and verify by hand in the editor; if not, wait for the site to come back.";
}

// Days left before an unverified scheme leaves students' results.
export function daysUntilHidden(lastVerifiedAt: Date | null, now: Date): number | null {
  if (!lastVerifiedAt) return null;
  return Math.max(0, FRESH_DAYS - Math.floor((now.getTime() - lastVerifiedAt.getTime()) / 86_400_000));
}
