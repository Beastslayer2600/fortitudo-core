import { requireOwner } from "@/auth";
import { Chat } from "@/components/chat";
import { Shell } from "@/components/shell";

export const dynamic = "force-dynamic";

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireOwner();
  const { q } = await searchParams;
  return (
    <Shell active="chat">
      <Chat initial={typeof q === "string" ? q.slice(0, 2000) : ""} />
    </Shell>
  );
}
