// Reads Fortitudo Signal (the paid-API business) from the server only, so the admin
// token never reaches the browser. Sends nothing but an idea id and approve/reject.
// Off until SIGNAL_URL and SIGNAL_ADMIN_TOKEN are set in Vercel.

export interface SignalOverview {
  mode: string;
  payTo: string;
  revenue: { dayUsd: number; weekUsd: number };
  products: {
    slug: string; title: string; priceUsd: string;
    day: { calls: number; paid: number; errors: number; revenueUsd: number };
    week: { calls: number; paid: number; revenueUsd: number };
  }[];
  ideas: { id: string; status: string; estUsdPerDay: number; competitors: number; marketUsdPerDay: number; source: string; decidedBy: string | null }[];
  report: { day: string; text: string } | null;
  factory?: { lastSeenAt: string | null; minutesAgo: number | null; state: "ok" | "late" | "down" | "never" };
  at: string;
}

export type SignalResult<T> = { ok: true; data: T } | { ok: false; error: string };

function settings(): { origin: URL; token: string } | null {
  const url = process.env.SIGNAL_URL;
  const token = process.env.SIGNAL_ADMIN_TOKEN;
  if (!url || !token) return null;
  const u = new URL(url);
  if (u.protocol !== "https:" || u.username || u.password) return null;
  return { origin: new URL(u.origin), token };
}

export const signalConfigured = () => settings() !== null;

async function call<T>(path: string, init: RequestInit = {}): Promise<SignalResult<T>> {
  const s = settings();
  if (!s) return { ok: false, error: "Signal is not connected. Set SIGNAL_URL and SIGNAL_ADMIN_TOKEN in Vercel." };
  try {
    const res = await fetch(new URL(path, s.origin), {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${s.token}`, "Content-Type": "application/json" },
    });
    if (res.status === 401) return { ok: false, error: "Signal refused the token. Check SIGNAL_ADMIN_TOKEN." };
    if (res.status === 409) return { ok: false, error: "That idea is already building or live." };
    if (!res.ok) return { ok: false, error: `Signal answered ${res.status}.` };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, error: "Could not reach Signal." };
  }
}

export const getSignalOverview = () => call<SignalOverview>("/api/admin/overview");

export function decideIdea(id: string, action: "approve" | "reject") {
  if (!/^[a-z0-9-]{1,64}$/.test(id)) return Promise.resolve<SignalResult<unknown>>({ ok: false, error: "Not a valid idea." });
  return call(`/api/admin/ideas/${id}`, { method: "POST", body: JSON.stringify({ action, by: "phone" }) });
}
