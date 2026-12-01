import { notFound } from "next/navigation";
import { Suspense } from "react";
import AdultGate from "@/components/AdultGate";
import ChatView from "@/components/ChatView";
import { getCreatorId } from "@/lib/creator";
import { findCharacter } from "@/lib/store";

async function Chat({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await findCharacter(id, await getCreatorId());
  if (!c) notFound();
  const view = <ChatView character={{ id: c.id, name: c.name, tagline: c.tagline, greeting: c.greeting, imageUrl: c.imageUrl }} />;
  return c.isAdult ? <AdultGate>{view}</AdultGate> : view;
}

export default function ChatPage({ params }: PageProps<"/chat/[id]">) {
  return (
    <Suspense fallback={<p className="px-8 py-16 text-mist">대화를 여는 중…</p>}>
      <Chat params={params} />
    </Suspense>
  );
}
