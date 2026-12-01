import { Suspense } from "react";
import OpenChatRoom from "@/components/OpenChatRoom";

export const metadata = { title: "오픈채팅 · 다락" };

async function Room({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OpenChatRoom roomId={id} />;
}

export default function OpenChatRoomPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="py-16 text-center text-mist">들어가는 중…</p>}>
      <Room params={params} />
    </Suspense>
  );
}
