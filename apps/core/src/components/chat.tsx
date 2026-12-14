"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { CoreOrb, type OrbState } from "@/components/core-orb";
import { StatusBoard } from "@/components/status-board";
import { FRONTDESK_STORE, normalizeBaseUrl, parseSseChunk, toolNote } from "@/lib/frontdesk";

type ToolCall = { name: string; allowed: boolean; ok: boolean; note?: string };
type Turn = { role: "user" | "assistant"; text: string; tools?: ToolCall[]; failed?: boolean };
type LinkState = "unknown" | "online" | "offline";

const STORE = "fortitudo-chat";

type RunView = { status: "working" | "done"; outcome: string; reply: string | null; toolsCalled: ToolCall[] };

// The model runs on Gert's PC and can take a few minutes, so the run works in
// the background and the chat checks on it.
async function waitForRun(runId: string): Promise<RunView> {
  const started = Date.now();
  while (Date.now() - started < 7 * 60_000) {
    await new Promise((r) => setTimeout(r, Date.now() - started < 20_000 ? 1500 : 4000));
    const res = await fetch(`/api/agent/runs/${runId}`, { cache: "no-store" });
    if (!res.ok) continue;
    const run = (await res.json()) as RunView;
    if (run.status === "done") return run;
  }
  throw new Error("No reply yet. The run may still finish; check Drafts in a few minutes.");
}

function load(): Turn[] {
  try {
    const raw = sessionStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as Turn[]) : [];
  } catch {
    return [];
  }
}

function loadFrontDesk(): string | null {
  try {
    const raw = localStorage.getItem(FRONTDESK_STORE);
    return raw ? normalizeBaseUrl(raw) : null;
  } catch {
    return null;
  }
}

function ToolNote({ call }: { call: ToolCall }) {
  if (call.name === "save_draft" && call.ok && call.note) {
    return (
      <Link href={`/drafts/${call.note}`} className="tool tool-gold">
        Draft saved · open
      </Link>
    );
  }
  if (call.name === "read_content" && call.ok) return <span className="tool">Read content</span>;
  if (call.name === "hand_off" && call.ok) return <span className="tool tool-gold">Handed off{call.note ? ` · ${call.note}` : ""}</span>;
  if ((call.name === "get_status" || call.name === "get_job") && call.ok) return <span className="tool">Checked status</span>;
  return <span className="tool tool-bad">{call.allowed ? `${call.name} failed` : `${call.name} refused`}</span>;
}

export function Chat({ initial = "" }: { initial?: string } = {}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  // A question typed on the Today screen arrives here ready to send (it is not sent on its own).
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [frontDesk, setFrontDesk] = useState<string | null>(null);
  const [link, setLink] = useState<LinkState>("unknown");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [urlError, setUrlError] = useState("");
  const [boardKey, setBoardKey] = useState(0);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTurns(load());
    const saved = loadFrontDesk();
    setFrontDesk(saved);
    setUrlInput(saved ?? "");
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify(turns.slice(-40)));
    } catch {}
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  // Is the front desk reachable? Checked now and every 15 s. When it is not,
  // the chat says so and the status board (read from the core) carries on.
  useEffect(() => {
    if (!frontDesk) {
      setLink("unknown");
      return;
    }
    let stop = false;
    const ping = async () => {
      try {
        const res = await fetch(`${frontDesk}/health`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
        if (!stop) setLink(res.ok ? "online" : "offline");
      } catch {
        if (!stop) setLink("offline");
      }
    };
    void ping();
    const t = setInterval(ping, 15_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [frontDesk]);

  function saveFrontDesk(e: FormEvent) {
    e.preventDefault();
    if (!urlInput.trim()) {
      clearFrontDesk();
      return;
    }
    const url = normalizeBaseUrl(urlInput);
    if (!url) {
      setUrlError("Use the https address from Tailscale Serve, for example https://laptop.your-tailnet.ts.net");
      return;
    }
    try {
      localStorage.setItem(FRONTDESK_STORE, url);
    } catch {}
    setUrlError("");
    setUrlInput(url);
    setFrontDesk(url);
    setSettingsOpen(false);
  }

  function clearFrontDesk() {
    try {
      localStorage.removeItem(FRONTDESK_STORE);
    } catch {}
    setUrlInput("");
    setUrlError("");
    setFrontDesk(null);
    setSettingsOpen(false);
  }

  // Streams the reply from the front desk and fills the last turn as it arrives.
  async function sendToFrontDesk(base: string, message: string, history: Turn[]) {
    const messages = [...history.map((t) => ({ role: t.role, content: t.text })), { role: "user", content: message }];
    let res: Response;
    try {
      res = await fetch(`${base}/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages }),
      });
    } catch {
      setLink("offline");
      throw new Error("Front desk offline. Your laptop is closed or out of reach. The status board below still shows the queue.");
    }
    if (!res.ok || !res.body) throw new Error(`The front desk returned ${res.status}.`);
    setLink("online");

    setTurns((t) => [...t, { role: "assistant", text: "", tools: [] }]);
    const patch = (fn: (turn: Turn) => Turn) => setTurns((t) => t.map((x, i) => (i === t.length - 1 ? fn(x) : x)));
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = parseSseChunk(buffer);
      buffer = rest;
      for (const ev of events) {
        if (ev.type === "token") patch((x) => ({ ...x, text: x.text + ev.text }));
        else if (ev.type === "tool") {
          const { ok, note } = toolNote(ev.name, ev.result);
          patch((x) => ({ ...x, tools: [...(x.tools ?? []), { name: ev.name, allowed: true, ok, note }] }));
          setBoardKey((k) => k + 1);
        } else if (ev.type === "error") patch((x) => ({ ...x, text: x.text || ev.message, failed: true }));
      }
    }
    patch((x) => ({ ...x, text: x.text || "(no reply)" }));
  }

  async function sendToCore(message: string, history: Turn[]) {
    const res = await fetch("/api/agent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message, history: history.map(({ role, text }) => ({ role, text })) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.runId) throw new Error(data.error ?? `The agent returned ${res.status}.`);
    const run = await waitForRun(data.runId);
    const failed = run.outcome.startsWith("error") || run.outcome.startsWith("refused");
    setTurns((t) => [...t, { role: "assistant", text: run.reply || "(no reply)", tools: run.toolsCalled, failed }]);
  }

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    const history = turns.filter((t) => !t.failed);
    setTurns((t) => [...t, { role: "user", text: message }]);
    setDraft("");
    setBusy(true);
    try {
      if (frontDesk) await sendToFrontDesk(frontDesk, message, history);
      else await sendToCore(message, history);
    } catch (err) {
      const text = err instanceof Error ? err.message : "The request failed.";
      setTurns((t) => [...t, { role: "assistant", text, failed: true }]);
    } finally {
      setBusy(false);
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  const offline = !!frontDesk && link === "offline";
  const orb: OrbState = busy ? "busy" : !frontDesk ? "core" : link === "online" ? "online" : link === "offline" ? "offline" : "checking";
  const STATE_T: Record<OrbState, string> = { busy: "Working", core: "Core agent", online: "Online", offline: "Offline", checking: "Checking" };
  const STATE_S: Record<OrbState, string> = {
    busy: frontDesk ? "The front desk is replying." : "Running on your PC. This can take a minute or two.",
    core: "Talking to the core's own agent. Add the front desk to reach your laptop.",
    online: "Your laptop's front desk is listening.",
    offline: "Your laptop is closed or out of reach. The status board still reads from the core.",
    checking: "Reaching your laptop…",
  };
  const IDEAS = ["Give me five angles for a guide on emergency funds", "Draft page copy for the Fortitudo Studio homepage", "What is already written and waiting in drafts?"];

  return (
    <main className="chat">
      <div className="chat-scroll">
        <section className="cmd" aria-label="Front desk" data-state={orb}>
          <CoreOrb state={orb} size={84} />
          <div className="cmd-text">
            <p className="label">{frontDesk ? "Front desk" : "The agent"}</p>
            <p className="cmd-state" aria-live="polite">
              <span className="cmd-dot" aria-hidden="true" />
              {STATE_T[orb]}
            </p>
            <p className="cmd-sub">{STATE_S[orb]}</p>
          </div>
          <button type="button" onClick={() => setSettingsOpen((o) => !o)} className="cmd-gear" aria-expanded={settingsOpen} aria-label={settingsOpen ? "Close front desk setting" : "Front desk setting"} title="Front desk setting">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        </section>

        {settingsOpen ? (
          <form onSubmit={saveFrontDesk} className="glass settings rise">
            <label htmlFor="frontdesk-url" className="text-sm text-muted">
              Front desk address. The https address Tailscale Serve gives your laptop. Leave empty to chat with the core&apos;s own agent.
            </label>
            <input
              id="frontdesk-url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="https://laptop.your-tailnet.ts.net"
              className="field"
            />
            {urlError ? <p className="text-sm text-muted">{urlError}</p> : null}
            <div className="flex gap-3">
              <button type="submit" className="btn-gold">
                Save
              </button>
              {frontDesk ? (
                <button type="button" onClick={clearFrontDesk} className="btn-ghost">
                  Remove
                </button>
              ) : null}
            </div>
          </form>
        ) : null}

        <StatusBoard refreshKey={boardKey} />

        {turns.length === 0 ? (
          <div className="hero">
            <h1>
              What are we <em>building</em> today?
            </h1>
            <p>Ask for angles on a guide, a draft of page copy, or a look at what is already written. Drafts land in Drafts. You publish.</p>
            <div className="ideas">
              {IDEAS.map((idea, i) => (
                <button key={idea} type="button" className="idea" style={{ ["--i" as string]: i }} onClick={() => setDraft(idea)} disabled={offline}>
                  {idea}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="thread">
            {turns.map((turn, i) => {
              const live = busy && i === turns.length - 1 && turn.role === "assistant";
              return (
                <div key={i} className={`msg ${turn.role === "user" ? "msg-me" : "msg-ai"}${turn.failed ? " msg-failed" : ""}`}>
                  {turn.role === "assistant" ? <CoreOrb state={turn.failed ? "offline" : live ? "busy" : "online"} size={28} /> : null}
                  <div className="msg-body">
                    <p className="msg-who">{turn.role === "user" ? "You" : "Fortitudo"}</p>
                    <p className={`msg-text${live ? " streaming" : ""}`}>{turn.text}</p>
                    {turn.tools?.length ? (
                      <div className="tools">
                        {turn.tools.map((call, j) => (
                          <ToolNote key={j} call={call} />
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {busy && turns[turns.length - 1]?.role !== "assistant" ? (
          <div className="thinking rise" role="status">
            <span className="thinking-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {frontDesk ? "Front desk is replying" : "Working on your PC · this can take a minute or two"}
          </div>
        ) : null}
        <div ref={end} />
      </div>

      <form onSubmit={send} className="composer" data-off={offline || undefined}>
        <label htmlFor="message" className="sr-only">
          Message
        </label>
        <textarea
          id="message"
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          placeholder={offline ? "Front desk offline" : frontDesk ? "Write to the front desk" : "Write to the agent"}
          className="composer-in [field-sizing:content]"
        />
        <button type="submit" disabled={busy || !draft.trim() || offline} className="composer-send" aria-label="Send">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </form>
    </main>
  );
}
