// Keeps client detail out of jobs. Deliberately blunt: a false positive costs a
// rephrase, a false negative puts client data in the queue. Mirrors the check in
// the front-desk service, so a job is refused at both ends.

export const JOB_AGENTS = ["glm", "content", "helper"] as const;
export type JobAgent = (typeof JOB_AGENTS)[number];

export const MAX_TASK_CHARS = 2000;
export const MAX_RESULT_CHARS = 20000;

const PATTERNS: [RegExp, string][] = [
  [/[a-z]:[\\/]/i, "a file path"],
  [/\\\\[\w.-]+\\/, "a network path"],
  [/\bclients?\b[\\/]/i, "a client folder"],
  [/\b(?:werk[\\/]clients|liberty)\b/i, "client data"],
  [/\b\d{13}\b/, "an ID number"],
  [/\b\d{9,}\b/, "a long account or ID number"],
];

export function isJobAgent(v: unknown): v is JobAgent {
  return typeof v === "string" && (JOB_AGENTS as readonly string[]).includes(v);
}

/** Returns a reason when the task must be refused, otherwise null. */
export function refuseTask(task: string): string | null {
  if (!task.trim()) return "The task is empty.";
  if (task.length > MAX_TASK_CHARS) return `Keep the task under ${MAX_TASK_CHARS} characters.`;
  const what = jobDetail(task);
  return what ? `The task looks like it contains ${what}. Client detail never goes into a job.` : null;
}

/** What kind of client detail the text looks like it holds, or null. */
export function clientDetail(text: string): string | null {
  for (const [re, what] of PATTERNS) if (re.test(text)) return what;
  return null;
}

// A job's text gets the full check the front desk and the workers use
// (fortitudo-frontdesk/src/guard.ts, fortitudo-local/lib/worker/guard.ts). If the
// core were looser, it would queue a job that every worker then refuses.
// clientDetail above stays as it is for outreach emails, which may carry a
// business address and phone number.
const JOB_PATTERNS: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, "an email address"],
  [/\b(?:policy|polis|account|acc|rekening|member|lid|contract|kontrak)\s*(?:no\.?|nr\.?|number|nommer|#)?\s*[:#]?\s*[A-Z0-9][A-Z0-9-]{4,}/i, "a policy or account number"],
];
const UUID_ANY = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const joinDigits = (text: string) => text.replace(/(?<=\d)[\s\-.()/]+(?=[\d(])/g, "").replace(/(?<=\d)\(|\)(?=\d)/g, "");

/** What kind of client detail a job's text looks like it holds, or null. */
export function jobDetail(text: string): string | null {
  const basic = clientDetail(text.replace(UUID_ANY, " "));
  if (basic) return basic;
  const hasAt = text.includes("@"); // the email pattern is slow on long text without one
  for (const [re, what] of JOB_PATTERNS) if ((hasAt || what !== "an email address") && re.test(text)) return what;
  return /\d{9,}/.test(joinDigits(text.replace(UUID_ANY, " "))) ? "a long account, ID or phone number" : null;
}
