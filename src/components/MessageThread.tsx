"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api-client";
import { Button, ErrorNote } from "@/components/ui";

interface Message {
  id: string;
  senderRole: "BUYER" | "SUPPLIER" | "SYSTEM";
  kind: "TEXT" | "QUOTE" | "COUNTER_OFFER" | "SYSTEM";
  body: string;
  createdAt: string;
}

export function MessageThread({ threadId }: { threadId: string }) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function load() {
    try {
      const data = await api.get<Message[]>(`/api/threads/${threadId}/messages`);
      setMessages(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load messages.");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      await api.post(`/api/threads/${threadId}/messages`, { body: draft.trim() });
      setDraft("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send that message.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex max-h-64 flex-col gap-2 overflow-y-auto rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900">
        {messages === null && <p className="text-xs text-zinc-400">Loading messages…</p>}
        {messages?.length === 0 && <p className="text-xs text-zinc-400">No messages yet.</p>}
        {messages?.map((m) => (
          <div
            key={m.id}
            className={`max-w-[85%] rounded-lg px-3 py-1.5 text-sm ${
              m.senderRole === "SYSTEM"
                ? "mx-auto bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                : m.senderRole === "BUYER"
                  ? "self-start bg-white text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
                  : "self-end bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200"
            }`}
          >
            {m.kind === "QUOTE" && <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide opacity-60">Quote</div>}
            <div className="whitespace-pre-wrap">{m.body}</div>
          </div>
        ))}
      </div>
      {error && <ErrorNote message={error} />}
      <form onSubmit={send} className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Write a message…"
          className="flex-1 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <Button type="submit" variant="secondary" disabled={sending || !draft.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}
